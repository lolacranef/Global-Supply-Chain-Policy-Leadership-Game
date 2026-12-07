// Peer-to-peer settings (used when the game runs on static hosting such as GitHub Pages).
//
// By default PeerJS uses its free public broker (0.peerjs.com) only to introduce
// browsers to each other, plus its public STUN/TURN servers. Game traffic then
// flows directly between players' browsers.
//
// To use your own broker, run `npx peerjs --port 9000` somewhere and set:
//   peer: { host: 'peer.example.com', port: 443, path: '/', secure: true }
// To add your own TURN relay (helps on strict school/office networks):
//   peer: { config: { iceServers: [{ urls: 'stun:stun.l.google.com:19302' },
//                                  { urls: 'turn:turn.example.com:3478', username: 'u', credential: 'p' }] } }
export const CONFIG = {
  peer: {},
  // Prefix for broker IDs so room codes don't collide with other PeerJS apps.
  peerIdPrefix: 'lfd-gscg-',
};
