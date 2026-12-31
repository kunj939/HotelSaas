import Link from 'next/link';

export default function NotFound() {
  return <div className="night"><section className="wrap py-28"><h1 className="h1">Page not found</h1><p className="lead mt-4">The address may have changed.</p><Link href="/" className="btn mt-8">Go to the home page</Link></section></div>;
}
