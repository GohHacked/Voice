import React from 'react';

interface DialPadProps {
  value: string;
  onChange: (val: string) => void;
  onCall: () => void;
  disabled: boolean;
}

export const DialPad: React.FC<DialPadProps> = ({ value, onChange, onCall, disabled }) => {
  const handleNum = (num: string) => {
    if (value.length < 5) {
      onChange(value + num);
    }
  };

  const handleBackspace = () => {
    onChange(value.slice(0, -1));
  };

  return (
    <div className="flex flex-col items-center gap-6 w-full max-w-xs mx-auto">
      {/* Display */}
      <div className="text-4xl font-mono tracking-widest h-12 flex items-center justify-center text-white mb-4 border-b border-white/20 w-full">
        {value || <span className="text-white/20">_____</span>}
      </div>

      {/* Grid */}
      <div className="grid grid-cols-3 gap-6 w-full">
        {[1, 2, 3, 4, 5, 6, 7, 8, 9].map((num) => (
          <button
            key={num}
            onClick={() => handleNum(num.toString())}
            className="w-16 h-16 rounded-full bg-white/10 hover:bg-white/20 active:bg-white/30 text-2xl font-semibold backdrop-blur-sm transition-all flex items-center justify-center shadow-lg border border-white/5"
          >
            {num}
          </button>
        ))}
        <div className="flex items-center justify-center">
             {/* Empty slot for alignment */}
        </div>
        <button
          onClick={() => handleNum('0')}
          className="w-16 h-16 rounded-full bg-white/10 hover:bg-white/20 active:bg-white/30 text-2xl font-semibold backdrop-blur-sm transition-all flex items-center justify-center shadow-lg border border-white/5"
        >
          0
        </button>
        <button
          onClick={handleBackspace}
          className="w-16 h-16 rounded-full text-white/70 hover:text-white flex items-center justify-center"
        >
           <svg xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24" strokeWidth={1.5} stroke="currentColor" className="w-8 h-8">
            <path strokeLinecap="round" strokeLinejoin="round" d="M12 9.75L14.25 12m0 0l2.25 2.25M14.25 12l2.25-2.25M14.25 12l-2.25 2.25m-2.25-2.25l-2.25 2.25m0 0L9.75 12m0 0l-2.25-2.25M9.75 12l2.25 2.25M15.75 21H5.25A2.25 2.25 0 013 18.75V8.25A2.25 2.25 0 015.25 6H10" />
          </svg>
        </button>
      </div>

      {/* Call Button */}
      <button
        onClick={onCall}
        disabled={disabled || value.length === 0}
        className={`w-20 h-20 rounded-full flex items-center justify-center shadow-xl shadow-green-500/20 transition-all transform hover:scale-105 active:scale-95 mt-4 ${
          disabled || value.length === 0
            ? 'bg-gray-600 cursor-not-allowed opacity-50'
            : 'bg-green-500 hover:bg-green-400 text-white'
        }`}
      >
        <svg xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24" strokeWidth={2} stroke="currentColor" className="w-8 h-8">
          <path strokeLinecap="round" strokeLinejoin="round" d="M2.25 6.75c0 8.284 6.716 15 15 15h2.25a2.25 2.25 0 002.25-2.25v-1.372c0-.516-.351-.966-.852-1.091l-4.423-1.106c-.44-.11-.902.055-1.173.417l-.97 1.293c-.282.376-.769.542-1.21.38a12.035 12.035 0 01-7.143-7.143c-.162-.441.004-.928.38-1.21l1.293-.97c.363-.271.527-.734.417-1.173L6.963 3.102a1.125 1.125 0 00-1.091-.852H4.5A2.25 2.25 0 002.25 4.5v2.25z" />
        </svg>
      </button>
    </div>
  );
};