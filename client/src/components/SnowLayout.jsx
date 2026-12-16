import React from 'react';
import { Snowflake } from 'lucide-react';
import AuthPanel from './AuthPanel';

const SnowLayout = ({ children }) => {
  const snowflakes = React.useMemo(
    () => Array.from({ length: 20 }, (_, index) => ({
      id: index,
      top: `${((index * 47) % 100)}%`,
      left: `${((index * 61) % 100)}%`,
      fontSize: `${20 + (index % 5) * 4}px`,
    })),
    [],
  );

  return (
    <div className="min-h-screen bg-santa-red text-snow-white font-sans relative overflow-hidden">
      {/* Decorative Snowflakes */}
      <div className="absolute top-0 left-0 w-full h-full pointer-events-none opacity-20">
        {snowflakes.map((snowflake) => (
          <Snowflake 
            key={snowflake.id}
            className="absolute animate-pulse" 
            style={{
              top: snowflake.top,
              left: snowflake.left,
              fontSize: snowflake.fontSize,
            }} 
          />
        ))}
      </div>
      
      <div className="relative z-10 container mx-auto px-4 py-8">
        <header className="mb-8 text-center">
            <h1 className="text-5xl font-holiday text-santa-gold drop-shadow-md">
                Secret Santa
            </h1>
        </header>
        <AuthPanel />
        <main className="max-w-2xl mx-auto glass-panel rounded-xl p-8 shadow-2xl border border-white/20 relative z-20">
          {children}
        </main>
      </div>
    </div>
  );
};

export default SnowLayout;
