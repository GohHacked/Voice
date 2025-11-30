export interface UserProfile {
  id: string;
  createdAt: number;
  nickname?: string;
}

export enum CallStatus {
  IDLE = 'IDLE',
  CONNECTING = 'CONNECTING',
  RINGING = 'RINGING', // Outgoing ring
  INCOMING = 'INCOMING', // Incoming ring
  CONNECTED = 'CONNECTED',
  AI_CONNECTED = 'AI_CONNECTED',
  ENDED = 'ENDED',
}

export interface LogEntry {
  id: number;
  type: 'incoming' | 'outgoing' | 'missed';
  remoteId: string;
  timestamp: number;
  duration?: number;
}

// PeerJS Types (Simplified for TS since we load via CDN)
export interface Peer {
  on(event: string, callback: any): void;
  call(id: string, stream: MediaStream): MediaConnection;
  destroy(): void;
  id: string;
}

export interface MediaConnection {
  on(event: string, callback: any): void;
  answer(stream: MediaStream): void;
  close(): void;
  peer: string;
}

declare global {
  interface Window {
    Peer: any;
  }
}