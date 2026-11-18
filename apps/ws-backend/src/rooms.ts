import type { ClientMeta } from "./types.js";

export class RoomManager {
  private readonly rooms = new Map<string, Set<string>>();
  private readonly clients = new Map<string, ClientMeta>();

  addClient(client: ClientMeta) {
    this.clients.set(client.id, client);
  }

  removeClient(client: ClientMeta) {
    for (const room of client.rooms) this.leave(client, room);
    this.clients.delete(client.id);
  }

  join(client: ClientMeta, roomId: string) {
    let members = this.rooms.get(roomId);
    if (!members) {
      members = new Set();
      this.rooms.set(roomId, members);
    }
    members.add(client.id);
    client.rooms.add(roomId);
  }

  leave(client: ClientMeta, roomId: string) {
    this.rooms.get(roomId)?.delete(client.id);
    client.rooms.delete(roomId);
    if (this.rooms.get(roomId)?.size === 0) this.rooms.delete(roomId);
  }

  has(client: ClientMeta, roomId: string) {
    return client.rooms.has(roomId);
  }

  roomSize(roomId: string) {
    return this.rooms.get(roomId)?.size ?? 0;
  }

  allClients(): Iterable<ClientMeta> {
    return this.clients.values();
  }

  broadcast(roomId: string, event: object, exceptClientId?: string) {
    const data = JSON.stringify(event);

    if (roomId === "*" || roomId === "global") {
      for (const client of this.clients.values()) {
        if (client.id === exceptClientId) continue;
        if (client.ws.readyState === 1) client.ws.send(data);
      }
      return;
    }

    const members = this.rooms.get(roomId);
    if (!members) return;

    for (const clientId of members) {
      if (clientId === exceptClientId) continue;
      const client = this.clients.get(clientId);
      if (client?.ws.readyState === 1) client.ws.send(data);
    }
  }

  sendToUserInRoom(roomId: string, userId: string, event: object) {
    const members = this.rooms.get(roomId);
    if (!members) return;

    const data = JSON.stringify(event);
    for (const clientId of members) {
      const client = this.clients.get(clientId);
      if (client?.user.id === userId && client.ws.readyState === 1) client.ws.send(data);
    }
  }

  send(client: ClientMeta, event: object) {
    if (client.ws.readyState === 1) client.ws.send(JSON.stringify(event));
  }
}
