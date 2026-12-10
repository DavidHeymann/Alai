import { render } from 'preact';
import '@fontsource-variable/heebo';
import './styles.css';
import { App } from './App';
import { applyTheme } from './ui';
import { start } from './store';

applyTheme();
start();

render(<App />, document.getElementById('app')!);
