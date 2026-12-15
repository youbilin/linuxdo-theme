import { render } from 'preact';
import { PanelApp } from './App';

const root = document.getElementById('ext-root');
if (root) {
  render(<PanelApp />, root);
}
