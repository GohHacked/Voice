import React, { useState, useEffect, useRef, useCallback } from 'react';
import { StorageService } from './services/storage';
import { LiveClient } from './services/liveClient';
import { DialPad } from './components/DialPad';
import { Waveform } from './components/Waveform';
import { Background } from './components/Background';
import { UserProfile, CallStatus, MediaConnection, Peer } from './types';

// Gemini API Key from environment
const AI_ID = "00000";

// --- Ringtone Manager (Web Audio API) ---
const RingtoneManager = {
  ctx: null as AudioContext | null,
  oscList: [] as OscillatorNode[],
  timer: null as number | null,

  init() {
    if (!this.ctx) {
      this.ctx = new (window.AudioContext || (window as any).webkitAudioContext)();
    }
    // Attempt to resume if suspended (requires interaction history usually)
    if (this.ctx.state === 'suspended') {
      this.ctx.resume().catch(() => {});
    }
  },

  playIncoming() {
    this.stop();
    this.init();
    if (!this.ctx) return;
    const ctx = this.ctx;

    const playChime = () => {
      const now = ctx.currentTime;
      
      // Create a pleasant 3-note chime (Ethereal / Galaxy feel)
      // Notes: E5 (659Hz), B5 (987Hz), E6 (1318Hz)
      const frequencies = [659.25, 987.77, 1318.51];
      
      frequencies.forEach((freq, i) => {
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        
        osc.connect(gain);
        gain.connect(ctx.destination);
        
        osc.type = 'sine';
        osc.frequency.value = freq;
        
        const startTime = now + (i * 0.15); // Stagger notes
        
        gain.gain.setValueAtTime(0, startTime);
        gain.gain.linearRampToValueAtTime(0.1, startTime + 0.05);
        gain.gain.exponentialRampToValueAtTime(0.001, startTime + 2.0);
        
        osc.start(startTime);
        osc.stop(startTime + 2.0);
        
        this.oscList.push(osc);
      });
    };

    playChime();
    this.timer = window.setInterval(playChime, 3000);
  },

  playOutgoing() {
    this.stop();
    this.init();
    if (!this.ctx) return;
    const ctx = this.ctx;

    const playRingback = () => {
      const now = ctx.currentTime;
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      
      osc.connect(gain);
      gain.connect(ctx.destination);
      
      // Soft square wave for a digital phone feel, or sine for classic
      osc.type = 'sine';
      osc.frequency.value = 440; // Standard A4

      gain.gain.setValueAtTime(0, now);
      gain.gain.linearRampToValueAtTime(0.05, now + 0.1); // Soft attack
      gain.gain.setValueAtTime(0.05, now + 1.5);
      gain.gain.linearRampToValueAtTime(0, now + 1.8); // Soft release
      
      osc.start(now);
      osc.stop(now + 1.8);
      
      this.oscList.push(osc);
    };

    playRingback();
    this.timer = window.setInterval(playRingback, 3500); // Standard ring interval
  },

  stop() {
    if (this.timer) {
      window.clearInterval(this.timer);
      this.timer = null;
    }
    this.oscList.forEach(osc => {
      try {
        osc.stop();
        osc.disconnect();
      } catch (e) { /* ignore already stopped */ }
    });
    this.oscList = [];
  }
};

const App = () => {
  // State
  const [myId, setMyId] = useState<string>('');
  const [dialNumber, setDialNumber] = useState('');
  const [status, setStatus] = useState<CallStatus>(CallStatus.IDLE);
  const [incomingCallId, setIncomingCallId] = useState<string>('');
  const [callDuration, setCallDuration] = useState(0);
  const [isMuted, setIsMuted] = useState(false);
  const [permissionGranted, setPermissionGranted] = useState(false);
  const [connectionError, setConnectionError] = useState(false);

  // Refs
  const peerRef = useRef<Peer | null>(null);
  const connRef = useRef<MediaConnection | null>(null);
  const localStreamRef = useRef<MediaStream | null>(null);
  const remoteStreamRef = useRef<MediaStream | null>(null);
  const remoteAudioRef = useRef<HTMLAudioElement | null>(null);
  const liveClientRef = useRef<LiveClient | null>(null);
  const timerRef = useRef<number | null>(null);
  const reconnectTimeoutRef = useRef<number | null>(null);

  // --- Initialization ---

  const initUser = useCallback(async () => {
    try {
      let profile = await StorageService.getProfile();
      if (!profile) {
        // Generate new ID (Random 5 digits, ensuring it's not 00000)
        let newId = Math.floor(10000 + Math.random() * 90000).toString();
        profile = { id: newId, createdAt: Date.now() };
        await StorageService.saveProfile(profile);
      }
      setMyId(profile.id);
      initPeer(profile.id);
    } catch (err) {
      console.error("Failed to init DB", err);
    }
  }, []);

  const initPeer = (id: string) => {
    if (peerRef.current) {
        peerRef.current.destroy();
    }
    
    if (window.Peer) {
      const peer = new window.Peer(id, {
        debug: 1,
        config: {
            iceServers: [
                // Robust list of Google STUN servers to ensure connectivity across different networks
                { urls: 'stun:stun.l.google.com:19302' },
                { urls: 'stun:stun1.l.google.com:19302' },
                { urls: 'stun:stun2.l.google.com:19302' },
                { urls: 'stun:stun3.l.google.com:19302' },
                { urls: 'stun:stun4.l.google.com:19302' },
            ]
        }
      });
      
      peer.on('open', (id: string) => {
        console.log('My peer ID is: ' + id);
        setConnectionError(false);
      });

      peer.on('call', (call: MediaConnection) => {
        // Incoming call
        console.log('Incoming call from', call.peer);
        connRef.current = call;
        setIncomingCallId(call.peer);
        setStatus(CallStatus.INCOMING);
      });

      peer.on('error', (err: any) => {
        console.error("Peer error", err);
        if (err.type === 'unavailable-id') {
           // ID is taken (likely ghost session from reload). Retry after delay.
           console.log("ID taken, retrying in 2s...");
           setConnectionError(true);
           reconnectTimeoutRef.current = window.setTimeout(() => {
               initPeer(id);
           }, 2000);
        } else if (err.type === 'peer-unavailable') {
          alert("User not found or offline.");
          endCall();
        } else {
            setConnectionError(true);
        }
      });

      peerRef.current = peer;
    }
  };

  useEffect(() => {
    initUser();
    return () => {
      peerRef.current?.destroy();
      RingtoneManager.stop();
      if (reconnectTimeoutRef.current) clearTimeout(reconnectTimeoutRef.current);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // --- Audio Effects Handling ---
  useEffect(() => {
    if (status === CallStatus.INCOMING) {
      RingtoneManager.playIncoming();
    } else if (status === CallStatus.CONNECTING) {
      RingtoneManager.playOutgoing();
    } else {
      RingtoneManager.stop();
    }
  }, [status]);

  // --- Call Logic ---

  const startTimer = () => {
    setCallDuration(0);
    if (timerRef.current) window.clearInterval(timerRef.current);
    timerRef.current = window.setInterval(() => {
      setCallDuration(p => p + 1);
    }, 1000);
  };

  const getMedia = async () => {
    try {
      // Ensure AudioContext is active (user gesture catch-all)
      RingtoneManager.init();
      
      // Request audio with echo cancellation for better call quality
      const stream = await navigator.mediaDevices.getUserMedia({ 
          audio: { 
              echoCancellation: true,
              noiseSuppression: true,
              autoGainControl: true
          } 
      });
      localStreamRef.current = stream;
      setPermissionGranted(true);
      return stream;
    } catch (err) {
      console.error("Failed to get microphone", err);
      alert("Microphone permission required for calls.");
      return null;
    }
  };

  const makeCall = async () => {
    if (!dialNumber) return;
    
    // AI Call Route
    if (dialNumber === AI_ID) {
        setStatus(CallStatus.CONNECTING);
        const stream = await getMedia();
        if (!stream) {
            setStatus(CallStatus.IDLE);
            return;
        }

        setStatus(CallStatus.AI_CONNECTED);
        startTimer();

        if (process.env.API_KEY) {
            liveClientRef.current = new LiveClient({
                apiKey: process.env.API_KEY,
                onAudioData: (buffer) => {
                    // This is handled internally by LiveClient for playback
                },
                onClose: () => endCall()
            });
            await liveClientRef.current.connect(stream, (buffer) => {
               // Optional visualization callback
            });
        } else {
            alert("API_KEY not configured for AI.");
            endCall();
        }
        return;
    }

    // P2P Call Route
    setStatus(CallStatus.CONNECTING);
    // Play outgoing sound immediately
    
    const stream = await getMedia();
    
    if (stream && peerRef.current) {
      const call = peerRef.current.call(dialNumber, stream);
      connRef.current = call;
      
      call.on('stream', (remoteStream: MediaStream) => {
        console.log("Received remote stream (outgoing call)");
        setupRemoteAudio(remoteStream);
        setStatus(CallStatus.CONNECTED);
        startTimer();
      });

      call.on('close', () => {
        endCall();
      });
      
      call.on('error', (err: any) => {
        console.error("Call error:", err);
        alert("Connection failed");
        endCall();
      });
    } else {
      setStatus(CallStatus.IDLE);
    }
  };

  const answerCall = async () => {
    const call = connRef.current;
    if (!call) return;

    // Stop ringing
    RingtoneManager.stop();

    const stream = await getMedia();
    if (stream) {
      call.answer(stream); // Answer the call with an A/V stream.
      
      call.on('stream', (remoteStream: MediaStream) => {
        console.log("Received remote stream (incoming call)");
        setupRemoteAudio(remoteStream);
        setStatus(CallStatus.CONNECTED);
        startTimer();
      });
      
      call.on('close', () => endCall());
      call.on('error', (e: any) => {
          console.error("Call error", e);
          endCall();
      });
    } else {
      endCall();
    }
  };

  const setupRemoteAudio = (stream: MediaStream) => {
    remoteStreamRef.current = stream;
    
    if (remoteAudioRef.current) {
      const audioEl = remoteAudioRef.current;
      audioEl.srcObject = stream;
      
      // CRITICAL: Ensure property is set for iOS
      audioEl.playsInline = true; 
      
      // Attempt playback with retry logic for autoplay policies
      const attemptPlay = async () => {
          try {
              // Ensure we are not muted effectively
              audioEl.volume = 1.0;
              await audioEl.play();
              console.log("Audio playback started successfully");
          } catch (err) {
              console.warn("Autoplay blocked, waiting for interaction or retrying...", err);
              // Fallback: Add a one-time global click listener to resume audio
              // This handles cases where the browser doesn't consider the "Answer" click sufficient
              const resume = () => {
                  audioEl.play();
                  document.removeEventListener('click', resume);
                  document.removeEventListener('touchstart', resume);
              };
              document.addEventListener('click', resume);
              document.addEventListener('touchstart', resume);
          }
      };
      
      attemptPlay();
    }
  };

  const endCall = () => {
    // Cleanup P2P
    connRef.current?.close();
    
    // Cleanup AI
    liveClientRef.current?.disconnect();
    
    // Cleanup Media
    localStreamRef.current?.getTracks().forEach(track => track.stop());
    
    // Reset Refs
    connRef.current = null;
    localStreamRef.current = null;
    remoteStreamRef.current = null;
    liveClientRef.current = null;

    if (remoteAudioRef.current) {
        remoteAudioRef.current.srcObject = null;
    }

    if (timerRef.current) window.clearInterval(timerRef.current);
    
    // Stop any ringtones
    RingtoneManager.stop();

    setStatus(CallStatus.IDLE);
    setIncomingCallId('');
    setCallDuration(0);
    setIsMuted(false);
  };

  const toggleMute = () => {
    if (localStreamRef.current) {
      const audioTrack = localStreamRef.current.getAudioTracks()[0];
      if (audioTrack) {
        audioTrack.enabled = !audioTrack.enabled;
        setIsMuted(!audioTrack.enabled);
      }
    }
  };

  const formatTime = (seconds: number) => {
    const mins = Math.floor(seconds / 60);
    const secs = seconds % 60;
    return `${mins}:${secs.toString().padStart(2, '0')}`;
  };

  return (
    <div className="min-h-screen font-sans overflow-hidden flex flex-col relative">
      {/* 
         Hidden audio element for WebRTC stream. 
         CRITICAL: Do NOT use display:none (className="hidden"). 
         We use a special class to hide it visually but keep it in DOM layout for mobile browsers.
      */}
      <audio 
        ref={remoteAudioRef} 
        autoPlay 
        playsInline 
        controls={false}
        className="invisible-audio" 
      />

      {/* New Animated Background */}
      <Background />

      {/* Main Container */}
      <main className="flex-1 flex flex-col relative z-10 w-full max-w-md mx-auto h-full p-6">
        
        {/* Header */}
        <header className="flex justify-between items-center mb-8 pt-4">
            <div>
                <h1 className="text-2xl font-bold tracking-tight bg-clip-text text-transparent bg-gradient-to-r from-indigo-400 to-cyan-400">
                Nexus Voice
                </h1>
                <p className="text-xs text-slate-400 mt-1 flex items-center gap-1">
                    <span className={`w-2 h-2 rounded-full ${connectionError ? 'bg-amber-500 animate-pulse' : 'bg-emerald-500'}`}></span>
                    {connectionError ? 'Reconnecting...' : 'Online • Encrypted'}
                </p>
            </div>
            <div className="flex flex-col items-end">
                <span className="text-xs text-slate-400 uppercase tracking-wider">My ID</span>
                <span className="text-xl font-mono font-semibold text-white tracking-widest drop-shadow-md">
                    {myId || <span className="animate-pulse">...</span>}
                </span>
            </div>
        </header>

        {/* Content Switcher */}
        <div className="flex-1 flex flex-col justify-center">
            
            {status === CallStatus.IDLE && (
                <div className="flex flex-col items-center animate-in fade-in duration-500">
                   <div className="mb-12 text-center bg-slate-800/40 backdrop-blur-md p-6 rounded-2xl border border-white/5 shadow-xl">
                        <p className="text-slate-200 mb-2 font-light">Enter 5-digit ID to call</p>
                        <p className="text-xs text-slate-400">Try <span className="text-indigo-400 font-mono font-bold">00000</span> for AI Assistant</p>
                   </div>
                   <DialPad 
                     value={dialNumber} 
                     onChange={setDialNumber} 
                     onCall={makeCall}
                     disabled={!myId || connectionError}
                   />
                </div>
            )}

            {status === CallStatus.INCOMING && (
                 <div className="flex flex-col items-center justify-center animate-pulse-slow">
                    <div className="w-32 h-32 rounded-full bg-indigo-500/20 flex items-center justify-center mb-6 relative backdrop-blur-sm">
                        <div className="absolute w-full h-full rounded-full border border-indigo-500 animate-ping-slow"></div>
                        <svg xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24" strokeWidth={1.5} stroke="currentColor" className="w-12 h-12 text-indigo-300">
                            <path strokeLinecap="round" strokeLinejoin="round" d="M14.25 9.75v-4.5m0 4.5h4.5m-4.5 0l6-6m-3 18c-8.284 0-15-6.716-15-15V4.5A2.25 2.25 0 014.5 2.25h1.372c.516 0 .966.351 1.091.852l1.106 4.423c.11.44-.055.902-.417 1.173l-1.293.97c-.106.081-.191.174-.264.275" />
                        </svg>
                    </div>
                    <h2 className="text-4xl font-light mb-2 text-white drop-shadow-lg tracking-widest">{incomingCallId}</h2>
                    <p className="text-indigo-200 mb-12 uppercase tracking-widest text-sm">Incoming Call...</p>
                    
                    <div className="flex gap-12">
                        <button onClick={endCall} className="w-20 h-20 rounded-full bg-red-500 hover:bg-red-600 flex items-center justify-center shadow-lg shadow-red-500/30 transition-transform hover:scale-110 active:scale-95">
                            <svg xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24" strokeWidth={2} stroke="currentColor" className="w-8 h-8">
                                <path strokeLinecap="round" strokeLinejoin="round" d="M6 18L18 6M6 6l12 12" />
                            </svg>
                        </button>
                        <button onClick={answerCall} className="w-20 h-20 rounded-full bg-green-500 hover:bg-green-600 flex items-center justify-center shadow-lg shadow-green-500/30 transition-transform hover:scale-110 animate-bounce active:scale-95">
                             <svg xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24" strokeWidth={2} stroke="currentColor" className="w-8 h-8">
                                <path strokeLinecap="round" strokeLinejoin="round" d="M2.25 6.75c0 8.284 6.716 15 15 15h2.25a2.25 2.25 0 002.25-2.25v-1.372c0-.516-.351-.966-.852-1.091l-4.423-1.106c-.44-.11-.902.055-1.173.417l-.97 1.293c-.282.376-.769.542-1.21.38a12.035 12.035 0 01-7.143-7.143c-.162-.441.004-.928.38-1.21l1.293-.97c.363-.271.527-.734.417-1.173L6.963 3.102a1.125 1.125 0 00-1.091-.852H4.5A2.25 2.25 0 002.25 4.5v2.25z" />
                             </svg>
                        </button>
                    </div>
                 </div>
            )}

            {(status === CallStatus.CONNECTED || status === CallStatus.CONNECTING || status === CallStatus.AI_CONNECTED) && (
                <div className="flex flex-col items-center justify-between h-3/4 animate-in slide-in-from-bottom duration-500">
                    <div className="flex flex-col items-center mt-8">
                        <div className="w-32 h-32 rounded-full bg-slate-800/50 backdrop-blur border border-white/10 flex items-center justify-center mb-6 shadow-2xl relative overflow-hidden">
                           <div className="absolute inset-0 bg-gradient-to-tr from-indigo-500/20 to-purple-500/20"></div>
                           <span className="text-4xl font-mono text-white relative z-10">
                             {status === CallStatus.AI_CONNECTED ? 'AI' : dialNumber || incomingCallId}
                           </span>
                        </div>
                        <h2 className="text-lg text-indigo-200 uppercase tracking-widest mb-2">
                            {status === CallStatus.CONNECTING ? 'Connecting...' : status === CallStatus.AI_CONNECTED ? 'Gemini Live' : 'Connected'}
                        </h2>
                        <p className="text-3xl font-light font-mono text-white drop-shadow-md">{formatTime(callDuration)}</p>
                    </div>

                    {/* Audio Visualizer */}
                    <div className="w-full flex items-center justify-center my-8 backdrop-blur-sm bg-white/5 rounded-xl p-4 border border-white/5">
                       <Waveform 
                        stream={localStreamRef.current || undefined} 
                        isActive={status !== CallStatus.CONNECTING}
                       />
                    </div>

                    {/* Controls */}
                    <div className="grid grid-cols-2 gap-8 mb-8">
                        <button 
                            onClick={toggleMute}
                            className={`w-20 h-20 rounded-full flex items-center justify-center backdrop-blur-md border transition-all ${isMuted ? 'bg-white text-slate-900 border-white shadow-lg shadow-white/20' : 'bg-white/10 text-white border-white/20 hover:bg-white/20'}`}
                        >
                            {isMuted ? (
                                <svg xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24" strokeWidth={1.5} stroke="currentColor" className="w-8 h-8">
                                    <path strokeLinecap="round" strokeLinejoin="round" d="M17.25 9.75L19.5 12m0 0l2.25 2.25M19.5 12l2.25-2.25M19.5 12l-2.25 2.25m-10.5-6l4.72-4.72a.75.75 0 011.28.53v15.88a.75.75 0 01-1.28.53l-4.72-4.72H4.51c-.88 0-1.704-.507-1.938-1.354A9.01 9.01 0 012.25 12c0-.83.112-1.633.322-2.396C2.806 8.756 3.63 8.25 4.51 8.25H6.75z" />
                                    <path strokeLinecap="round" strokeLinejoin="round" d="M3 3l18 18" />
                                </svg>
                            ) : (
                                <svg xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24" strokeWidth={1.5} stroke="currentColor" className="w-8 h-8">
                                    <path strokeLinecap="round" strokeLinejoin="round" d="M19.114 5.636a9 9 0 010 12.728M16.463 8.288a5.25 5.25 0 010 7.424M6.75 8.25l4.72-4.72a.75.75 0 011.28.53v15.88a.75.75 0 01-1.28.53l-4.72-4.72H4.51c-.88 0-1.704-.507-1.938-1.354A9.01 9.01 0 012.25 12c0-.83.112-1.633.322-2.396C2.806 8.756 3.63 8.25 4.51 8.25H6.75z" />
                                </svg>
                            )}
                        </button>
                        
                        <button 
                            onClick={endCall}
                            className="w-20 h-20 rounded-full bg-red-500 hover:bg-red-600 flex items-center justify-center shadow-lg shadow-red-500/40 transition-all hover:scale-105 active:scale-95"
                        >
                            <svg xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24" strokeWidth={2} stroke="currentColor" className="w-8 h-8">
                                <path strokeLinecap="round" strokeLinejoin="round" d="M15.75 9V5.25A2.25 2.25 0 0013.5 3h-6a2.25 2.25 0 00-2.25 2.25v13.5A2.25 2.25 0 007.5 21h6a2.25 2.25 0 002.25-2.25V15M12 9l-3 3m0 0l3 3m-3-3h12.75" />
                            </svg>
                        </button>
                    </div>
                </div>
            )}
        </div>
      </main>
    </div>
  );
};

export default App;