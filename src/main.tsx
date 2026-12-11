import { render } from 'preact';
import '@fontsource-variable/heebo';
import './styles.css';
import { App } from './App';
import { applyTheme, initBackButton } from './ui';
import { start } from './store';

applyTheme();
initBackButton();
start();

render(<App />, document.getElementById('app')!);
