import type { Response } from 'express';

interface SseClient {
  id: string;
  userId: string;
  role: string;
  res: Response;
}

class RealtimeService {
  private clients = new Map<string, SseClient>();

  addClient(id: string, userId: string, role: string, res: Response) {
    this.clients.set(id, { id, userId, role, res });
    res.write(`event: connected\ndata: ${JSON.stringify({ status: 'ok', time: new Date().toISOString() })}\n\n`);
  }

  removeClient(id: string) {
    this.clients.delete(id);
  }

  private writeEvent(res: Response, event: string, data: unknown) {
    try {
      res.write(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`);
    } catch {
      // Ignore closed socket writes
    }
  }

  sendToUser(userId: string, event: string, data: unknown) {
    for (const c of this.clients.values()) {
      if (c.userId === userId) this.writeEvent(c.res, event, data);
    }
  }

  broadcastAdmins(event: string, data: unknown) {
    const adminRoles = new Set(['SUPER_ADMIN', 'HOTEL_ADMIN', 'RESTAURANT_ADMIN', 'TOUR_OPERATOR']);
    for (const c of this.clients.values()) {
      if (adminRoles.has(c.role)) this.writeEvent(c.res, event, data);
    }
  }

  broadcastAll(event: string, data: unknown) {
    for (const c of this.clients.values()) {
      this.writeEvent(c.res, event, data);
    }
  }

  heartbeat() {
    for (const c of this.clients.values()) {
      try {
        c.res.write(': keepalive\n\n');
      } catch {
        this.clients.delete(c.id);
      }
    }
  }
}

export const realtime = new RealtimeService();
