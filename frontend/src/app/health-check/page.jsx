// src/app/health-check/page.jsx
'use client';

import { useState, useEffect } from 'react';

export default function HealthCheck() {
  const [status, setStatus] = useState('Checking...');

  useEffect(() => {
    const checkHealth = async () => {
      const response = await fetch(`${process.env.NEXT_PUBLIC_BACKEND_URL}/health`);
      if (response.ok) {
        setStatus('Backend is running!');
      } else {
        setStatus('Backend is not responding.');
      }
    };

    checkHealth();
  }, []);

  return (
    <div className="min-h-screen flex justify-center items-center">
      <h1>{status}</h1>
    </div>
  );
}
