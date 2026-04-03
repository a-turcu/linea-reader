import { ImageResponse } from 'next/og';

export const runtime = 'edge';
export const alt = 'Linea — Subtitles for Reading';
export const size = { width: 1200, height: 630 };
export const contentType = 'image/png';

export default async function Image() {
  return new ImageResponse(
    (
      <div
        style={{
          background: '#F5F1EB',
          width: '100%',
          height: '100%',
          display: 'flex',
          flexDirection: 'column',
          alignItems: 'center',
          justifyContent: 'center',
          fontFamily: 'serif',
        }}
      >
        <div style={{ fontSize: 32, color: '#A89E96', marginBottom: 16 }}>
          Linea
        </div>
        <div
          style={{
            fontSize: 64,
            color: '#1C1917',
            letterSpacing: '-0.01em',
            marginBottom: 12,
          }}
        >
          Subtitles for reading
        </div>
        <div style={{ fontSize: 24, color: '#6B6560' }}>
          Start reading real books in a new language.
        </div>
        <div
          style={{
            width: 60,
            height: 3,
            background: '#C4611F',
            borderRadius: 2,
            marginTop: 24,
          }}
        />
      </div>
    ),
    { ...size }
  );
}
