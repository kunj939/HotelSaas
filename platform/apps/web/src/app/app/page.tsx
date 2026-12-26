'use client';
import dynamic from 'next/dynamic';

// Signed-in screens depend on this browser's session and storage, so there is nothing to render on the server.
const Dashboard = dynamic(() => import('@/components/app/Dashboard').then((m) => m.Dashboard), { ssr: false, loading: () => <main className="grid min-h-dvh place-items-center text-lg">Opening your restaurant</main> });
export default function AppPage() { return <Dashboard />; }
