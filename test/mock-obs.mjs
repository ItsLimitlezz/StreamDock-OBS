/**
 * Minimal obs-websocket v5 server, just enough to exercise plugin/obs.js:
 * the Hello/Identify auth handshake, the request/response pairs the plugin
 * uses, and the events it reacts to. Pure node, no dependencies.
 */
import net from 'node:net';
import crypto from 'node:crypto';

const GUID = '258EAFA5-E914-47DA-95CA-C5AB0DC85B11';
const PASSWORD = 'test-password-123';
const SALT = crypto.randomBytes(32).toString('base64');

export function start(port) {
  return new Promise((resolve) => {
    const clients = new Set();

    const server = net.createServer((socket) => {
      let handshaken = false;
      let buffer = Buffer.alloc(0);

      socket.on('data', (chunk) => {
        buffer = Buffer.concat([buffer, chunk]);

        if (!handshaken) {
          const end = buffer.indexOf('\r\n\r\n');
          if (end === -1) return;
          const headers = buffer.subarray(0, end).toString();
          buffer = buffer.subarray(end + 4);
          const key = /sec-websocket-key:\s*(.+)/i.exec(headers)?.[1].trim();
          const accept = crypto.createHash('sha1').update(key + GUID).digest('base64');
          socket.write(
            'HTTP/1.1 101 Switching Protocols\r\n' +
            'Upgrade: websocket\r\nConnection: Upgrade\r\n' +
            `Sec-WebSocket-Accept: ${accept}\r\n\r\n`
          );
          handshaken = true;
          clients.add(socket);

          const challenge = crypto.randomBytes(32).toString('base64');
          socket.challenge = challenge;
          send(socket, { op: 0, d: { rpcVersion: 1, authentication: { challenge, salt: SALT } } });
          return;
        }

        // Decode as many complete client frames as we have.
        for (;;) {
          const frame = decode(buffer);
          if (!frame) break;
          buffer = frame.rest;
          if (frame.opcode === 8) { socket.end(); return; }
          if (frame.opcode !== 1) continue;
          handle(socket, JSON.parse(frame.payload.toString('utf8')));
        }
      });

      socket.on('error', () => {});
      socket.on('close', () => clients.delete(socket));
    });

    server.listen(port, '127.0.0.1', () => resolve({ server, clients, PASSWORD, broadcast(msg) {
      for (const c of clients) if (c.identified) send(c, msg);
    } }));
  });
}

// ---------- OBS behaviour ----------

const state = {
  currentScene: 'Starting Soon',
  scenes: ['Hold', 'Ended', 'Starting Soon', '3 - DJ Deck'],   // OBS order: bottom-up
  inputs: { 'Mic/Aux': false, 'Desktop Audio': true, 'Browser Source': false },
  browserSources: ['Browser Source', 'Alerts Overlay'],
  streaming: false,
  streamDuration: 0,
  recording: false,
  recordDuration: 0,
  recordPaused: false,
  virtualCam: false,
  refreshed: []          // browser sources that got a refresh press
};

function handle(socket, msg) {
  if (msg.op === 1) {
    const secret = crypto.createHash('sha256').update(PASSWORD + SALT).digest('base64');
    const expected = crypto.createHash('sha256').update(secret + socket.challenge).digest('base64');
    if (msg.d.authentication !== expected) {
      send(socket, { op: 2, d: { negotiatedRpcVersion: -1 } });
      socket.end();
      socket.authFailed = true;
      return;
    }
    socket.identified = true;
    socket.subscriptions = msg.d.eventSubscriptions;
    send(socket, { op: 2, d: { negotiatedRpcVersion: 1 } });
    return;
  }

  if (msg.op !== 6) return;
  const { requestType, requestId, requestData } = msg.d;
  const ok = (responseData) => send(socket, {
    op: 7, d: { requestType, requestId, requestStatus: { result: true, code: 100 }, responseData }
  });
  const fail = (comment) => send(socket, {
    op: 7, d: { requestType, requestId, requestStatus: { result: false, code: 600, comment } }
  });

  switch (requestType) {
    case 'GetSceneList':
      return ok({
        currentProgramSceneName: state.currentScene,
        scenes: state.scenes.map((sceneName, sceneIndex) => ({ sceneName, sceneIndex }))
      });

    case 'GetInputList':
      return ok({
        inputs: [...Object.keys(state.inputs), 'Text Source', 'Color Source']
          .map((inputName) => ({
            inputName,
            inputKind: state.browserSources.includes(inputName) ? 'browser_source' : 'other'
          }))
          .concat(state.browserSources
            .filter((n) => !(n in state.inputs))
            .map((inputName) => ({ inputName, inputKind: 'browser_source' })))
      });

    case 'GetInputMute':
      if (!(requestData.inputName in state.inputs)) return fail('no audio track');
      return ok({ inputMuted: state.inputs[requestData.inputName] });

    case 'GetStreamStatus':
      return ok({ outputActive: state.streaming, outputDuration: state.streamDuration });

    case 'GetRecordStatus':
      return ok({
        outputActive: state.recording,
        outputPaused: state.recordPaused,
        outputDuration: state.recordDuration
      });

    case 'GetVirtualCamStatus':
      return ok({ outputActive: state.virtualCam });

    case 'ToggleRecordPause':
      if (!state.recording) return fail('not recording');
      state.recordPaused = !state.recordPaused;
      ok({});
      return broadcastAll({ op: 5, d: { eventType: 'RecordStateChanged', eventData: {
        outputActive: true,
        outputState: state.recordPaused ? 'OBS_WEBSOCKET_OUTPUT_PAUSED' : 'OBS_WEBSOCKET_OUTPUT_RESUMED'
      } } });

    case 'ToggleVirtualCam':
      state.virtualCam = !state.virtualCam;
      ok({ outputActive: state.virtualCam });
      return broadcastAll({ op: 5, d: { eventType: 'VirtualcamStateChanged', eventData: { outputActive: state.virtualCam } } });

    case 'PressInputPropertiesButton':
      if (!state.browserSources.includes(requestData.inputName)) return fail('not a browser source');
      state.refreshed.push(`${requestData.inputName}:${requestData.propertyName}`);
      return ok({});

    case 'SetCurrentProgramScene':
      state.currentScene = requestData.sceneName;
      ok({});
      return broadcastAll({ op: 5, d: { eventType: 'CurrentProgramSceneChanged', eventData: { sceneName: state.currentScene } } });

    case 'ToggleInputMute': {
      const name = requestData.inputName;
      state.inputs[name] = !state.inputs[name];
      ok({ inputMuted: state.inputs[name] });
      return broadcastAll({ op: 5, d: { eventType: 'InputMuteStateChanged', eventData: { inputName: name, inputMuted: state.inputs[name] } } });
    }

    case 'ToggleStream':
      state.streaming = !state.streaming;
      ok({ outputActive: state.streaming });
      return broadcastAll({ op: 5, d: { eventType: 'StreamStateChanged', eventData: { outputActive: state.streaming, outputState: state.streaming ? 'OBS_WEBSOCKET_OUTPUT_STARTED' : 'OBS_WEBSOCKET_OUTPUT_STOPPED' } } });

    case 'ToggleRecord':
      state.recording = !state.recording;
      ok({ outputActive: state.recording });
      return broadcastAll({ op: 5, d: { eventType: 'RecordStateChanged', eventData: { outputActive: state.recording } } });

    default:
      return fail(`unknown request ${requestType}`);
  }
}

let allClients = new Set();
function broadcastAll(msg) { for (const c of allClients) if (c.identified) send(c, msg); }
export function registerClients(set) { allClients = set; }
export { state };

// ---------- framing ----------

function send(socket, obj) {
  const payload = Buffer.from(JSON.stringify(obj), 'utf8');
  let header;
  if (payload.length < 126) {
    header = Buffer.from([0x81, payload.length]);
  } else if (payload.length < 65536) {
    header = Buffer.alloc(4);
    header[0] = 0x81; header[1] = 126;
    header.writeUInt16BE(payload.length, 2);
  } else {
    header = Buffer.alloc(10);
    header[0] = 0x81; header[1] = 127;
    header.writeBigUInt64BE(BigInt(payload.length), 2);
  }
  socket.write(Buffer.concat([header, payload]));
}

function decode(buf) {
  if (buf.length < 2) return null;
  const opcode = buf[0] & 0x0f;
  const masked = (buf[1] & 0x80) !== 0;
  let len = buf[1] & 0x7f;
  let offset = 2;
  if (len === 126) { if (buf.length < 4) return null; len = buf.readUInt16BE(2); offset = 4; }
  else if (len === 127) { if (buf.length < 10) return null; len = Number(buf.readBigUInt64BE(2)); offset = 10; }
  const maskLen = masked ? 4 : 0;
  if (buf.length < offset + maskLen + len) return null;
  const mask = masked ? buf.subarray(offset, offset + 4) : null;
  const payload = Buffer.from(buf.subarray(offset + maskLen, offset + maskLen + len));
  if (mask) for (let i = 0; i < payload.length; i++) payload[i] ^= mask[i % 4];
  return { opcode, payload, rest: buf.subarray(offset + maskLen + len) };
}
