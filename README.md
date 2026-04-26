# time-slots-websocket

A real-time time slot booking system with WebSocket communication and admin management. Perfect for scheduling office hours, appointments, or any time-based booking needs.

![License: GPL v3](https://img.shields.io/badge/License-GPL%20v3-blue.svg)
![Node.js](https://img.shields.io/badge/Node.js-20.x-green)
![React](https://img.shields.io/badge/React-19.x-blue)

## Features

- **Real-time Updates** — All clients see changes instantly via WebSocket
- **Slot Management** — Three states: `free`, `pending`, and `taken`
- **Admin Mode** — Protected access to manage slots and configuration
- **Auto-expiry** — Pending slots expire after 5 minutes
- **Docker Support** — Easy deployment with Docker Compose
- **Responsive UI** — Clean Material Design interface

## How to Use

### Quick Start with Docker

```bash
# 1. Clone the repository
git clone https://github.com/gaborbeszedics/time-slots-websocket.git
cd time-slots-websocket

# 2. Configure the admin token
# Create backend/.env file:
echo "ADMIN_TOKEN=your_secure_password" > backend/.env

# 3. Start the application
docker-compose up -d
```

The application will be available at:
- **Frontend**: http://localhost:8080
- **Backend WebSocket**: ws://localhost:3001

### Booking a Slot

1. Open the frontend in your browser
2. Click on a **green (free)** time slot
3. Enter your name in the dialog
4. Click "Book" — the slot turns **yellow (pending)**
5. The slot becomes **red (taken)** when confirmed

### Managing Slots as Admin

1. Click the **lock icon** 🔒 in the bottom-right corner
2. Enter your admin token
3. Now you can:
   - **Edit any slot** — Click a slot to change its status or name
   - **Delete a slot** — Use the trash icon to free up a slot
   - **Update title/date** — Click the edit icon in the header

### Ending Admin Session

Click the **unlock icon** 🔓 to log out from admin mode.

---

## Configuration

### Backend Configuration

Edit `backend/data/config.json`:

```json
{
  "title": "Your Title Here",
  "date": "2026 April 26."
}
```

### Time Slots

Edit `backend/data/slots.json` to add or modify time slots:

```json
[
  {
    "time": "09:00 - 09:15",
    "status": "free",
    "name": "",
    "timestamp": 0
  }
]
```

### Environment Variables

| Variable | Description | Default |
|----------|-------------|---------|
| `ADMIN_TOKEN` | Admin password (recommended) | Uses `admin_token` from config.json |

Create `backend/.env`:

```bash
ADMIN_TOKEN=your_secure_password
```

---

## Development

### Prerequisites

- Node.js 20+
- Docker & Docker Compose (optional)

### Local Development (without Docker)

**Backend:**

```bash
cd backend
npm install
# Set ADMIN_TOKEN or edit data/config.json
npm start
```

**Frontend:**

```bash
cd frontend
npm install
npm run dev
```

### Environment Variables for Frontend

Create `frontend/.env`:

```bash
VITE_WS_URL=ws://localhost:3001
```

---

## Docker Deployment

### Build and Run

```bash
# Build images
docker-compose build

# Start all services
docker-compose up -d

# View logs
docker-compose logs -f

# Stop services
docker-compose down
```

### Production Tips

1. **Set a strong admin token** — Use environment variable, not config file
2. **Persist data** — The `docker-compose.yml` mounts `./backend/data` to `/data` in the container
3. **Reverse proxy** — Put Nginx in front for HTTPS termination

---

## Architecture

```
┌─────────────┐     WebSocket      ┌─────────────┐
│   Frontend  │ ◄────────────────► │   Backend   │
│   (React)   │                    │  (Node.js)  │
└─────────────┘                    └─────────────┘
       │                                  │
       │ HTTP                             │ File I/O
       ▼                                  ▼
   Browser                          data/
                                   ├── config.json
                                   └── slots.json
```

### WebSocket Messages

| Type | Direction | Description |
|------|-----------|-------------|
| `state` | Server → Client | Full state sync |
| `updateOne` | Client → Server | User books/releases a slot |
| `adminUpdate` | Client → Server | Admin modifies slot/config |
| `verifyAdmin` | Client → Server | Admin authentication |
| `adminVerified` | Server → Client | Auth result |

---

## License

This project is licensed under the **GNU General Public License v3.0**.

See [LICENSE](LICENSE) for full text.
