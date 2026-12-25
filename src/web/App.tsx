import { useEffect } from 'react';
import { useRoute } from './router';
import { Ask } from './screens/Ask';
import { Join } from './screens/Join';
import { Watch } from './screens/Watch';

export function App() {
  const route = useRoute();
  useEffect(() => {
    document.documentElement.scrollTop = 0;
  }, [route.name]);

  if (route.name === 'ask') return <Ask />;
  if (route.name === 'session') return <Watch key={route.id} sessionId={route.id} />;
  if (route.name === 'join') return <Join key={route.token} token={route.token} />;
  return (
    <main className="page narrow">
      <h1>Bhav</h1>
      <p>This page does not exist.</p>
      <a className="button" href="#/">
        Start a new order
      </a>
    </main>
  );
}
