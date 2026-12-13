import './style.css';
import { App } from './app';
import { registerServiceWorker } from './pwa/register';

// Stop iOS pinch-zoom and double-tap zoom from fighting the table.
document.addEventListener('gesturestart', (e) => e.preventDefault());

const app = new App(document.querySelector<HTMLElement>('#app')!);
void app.start();
registerServiceWorker(() => (app.updateReady = true));
