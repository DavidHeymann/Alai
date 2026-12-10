import { render } from 'preact';
import '@fontsource-variable/heebo';
import './styles.css';
import { App } from './App';

render(<App />, document.getElementById('app')!);
