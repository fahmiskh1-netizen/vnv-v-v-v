
export enum ConnectionStatus {
  DISCONNECTED = 'disconnected',
  CONNECTING = 'connecting',
  CONNECTED = 'connected',
  ERROR = 'error',
}

export type Sender = 'user' | 'bot';

export interface Attachment {
  type: 'image';
  url: string;
}

export interface Message {
  id: string;
  text: string;
  sender: Sender;
  timestamp: Date;
  isFinal?: boolean;
  attachment?: Attachment;
}

export interface AudioVisualizerProps {
  analyser: AnalyserNode | null;
  isPlaying: boolean;
}
