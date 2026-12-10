import { render } from 'preact';
import '@fontsource-variable/heebo';
import './styles.css';
import { App } from './App';
import { start } from './store';

start();

render(<App />, document.getElementById('app')!);
