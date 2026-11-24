// Launches the Electron app. Clears ELECTRON_RUN_AS_NODE, which editors such as VS Code set for
// their child processes and which would make Electron run as plain Node instead of an app.
import { spawn } from 'node:child_process';
import electron from 'electron'; // the npm package exports the path to the Electron binary

const env = { ...process.env };
delete env.ELECTRON_RUN_AS_NODE;
// Optional first argument: the app folder to run (defaults to this project).
const [appPath = '.', ...rest] = process.argv.slice(2);
const child = spawn(electron, [appPath, ...rest], { stdio: 'inherit', env });
child.on('exit', (code, signal) => process.exit(signal ? 1 : (code ?? 0)));
