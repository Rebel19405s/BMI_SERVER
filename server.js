// === server.js ===
const express = require('express');
const path = require('path');
const { exec } = require('child_process');
const connectDB = require('./config/database');
const patientRoutes = require('./routes/patientRoutes');


const app = express();
const PORT = 3000;

// connect DB
connectDB();

// middleware
app.use(express.json());
app.use(express.urlencoded({ extended: true }));
app.set('view engine', 'ejs');
app.set('views', path.join(__dirname, 'views'));
app.use(express.static('public'));

// routes
app.get('/', (req, res) => res.render('mobile'));
app.get('/desktop', (req, res) => res.render('desktop'));
app.use('/api', patientRoutes);

// --- Socket.IO setup ---
const http = require('http');
const { Server } = require('socket.io');
const server = http.createServer(app);
const io = new Server(server, { cors: { origin: '*' } });

// make socket globally available (for controllers)
global.io = io;

io.on('connection', socket => {
  console.log('Desktop client connected:', socket.id);

  // send current queue immediately if needed
  const { patientQueue } = require('./controllers/patientController');
  socket.emit('queueUpdate', patientQueue);

  socket.on('disconnect', () => {
    console.log('Client disconnected:', socket.id);
  });
});

// helper: get local IP
function getLocalIPAddress() {
  const os = require('os');
  const interfaces = os.networkInterfaces();
  for (const name of Object.keys(interfaces)) {
    for (const iface of interfaces[name]) {
      if (iface.family === 'IPv4' && !iface.internal) {
        return iface.address;
      }
    }
  }
  return 'localhost';
}

// start server
// === bottom of server.js ===
server.listen(PORT, () => {
  const localIP = getLocalIPAddress();

  console.log(`Server running on http://localhost:${PORT}`);
  console.log(`Share this address with mobile devices: http://${localIP}:${PORT}`);
  console.log(`Local IP Address: ${localIP}`);

  // --- Auto open desktop view ---
  const url = `http://localhost:${PORT}/desktop`;
  let command;
  const width = 900;
  const height = 1600 * 0.15 - 10;

  if (process.platform === 'win32') {
    command = `start chrome --app=${url} --window-size=${width},${height} || start msedge --app=${url} --window-size=${width},${height}`;
  } else if (process.platform === 'darwin') {
    command = `open -a "Google Chrome" --args --app=${url} --window-size=${width},${height}`;
  } else {
    command = `google-chrome --app=${url} --window-size=${width},${height} || chromium --app=${url} --window-size=${width},${height}`;
  }

  exec(command, (error) => {
    if (error) {
      console.log('Could not open browser automatically. Please open manually:', url);
    }
  });
});
