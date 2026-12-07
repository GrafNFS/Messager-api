// web/src/api.ts
const API_BASE = '/api';

function getHeaders() {
  const token = localStorage.getItem('auth_token');
  return {
    'Content-Type': 'application/json',
    Authorization: `Bearer ${token}`,
  };
}

export interface User {
  id: string;
  username: string;
  displayName?: string;
  avatarUrl?: string;
  isOnline?: boolean;
}

export interface Chat {
  chatId: string;
  contactName: string;
  lastMessage?: string;
  lastMessageTime?: number;
  unreadCount?: number;
  isOnline?: boolean;
  avatarUrl?: string;
}

export interface Message {
  id: string;
  senderId: string;
  payload: any;
  timestamp: number;
  delivered: boolean;
}

// Получить список чатов
export async function fetchChats(): Promise<string[]> {
  const resp = await fetch(`${API_BASE}/chats`, {
    headers: getHeaders(),
  });
  if (!resp.ok) throw new Error('Failed to fetch chats');
  return resp.json();
}

// Получить историю сообщений чата
export async function fetchMessages(chatId: string, since?: number): Promise<Message[]> {
  const url = since ? `${API_BASE}/chats/${chatId}/messages?since=${since}` : `${API_BASE}/chats/${chatId}/messages`;
  const resp = await fetch(url, {
    headers: getHeaders(),
  });
  if (!resp.ok) throw new Error('Failed to fetch messages');
  return resp.json();
}

// Получить профиль пользователя
export async function fetchUserProfile(userId: string): Promise<User> {
  const resp = await fetch(`${API_BASE}/users/${userId}/profile`, {
    headers: getHeaders(),
  });
  if (!resp.ok) throw new Error('Failed to fetch profile');
  return resp.json();
}

// Получить мой профиль
export async function fetchMyProfile(): Promise<User> {
  const resp = await fetch(`${API_BASE}/myprofile`, {
    headers: getHeaders(),
  });
  if (!resp.ok) throw new Error('Failed to fetch my profile');
  return resp.json();
}

// Обновить мой профиль
export async function updateMyProfile(data: { displayName?: string; phone?: string; avatarUrl?: string }) {
  const resp = await fetch(`${API_BASE}/myprofile`, {
    method: 'PUT',
    headers: getHeaders(),
    body: JSON.stringify(data),
  });
  if (!resp.ok) throw new Error('Failed to update profile');
  return resp.json();
}

// Получить мои контакты
export async function fetchMyContacts(): Promise<User[]> {
  const resp = await fetch(`${API_BASE}/contacts`, {
    headers: getHeaders(),
  });
  if (!resp.ok) throw new Error('Failed to fetch contacts');
  return resp.json();
}

// Поиск пользователей
export async function searchUsers(query: string): Promise<User[]> {
  const resp = await fetch(`${API_BASE}/users/search?q=${encodeURIComponent(query)}`, {
    headers: getHeaders(),
  });
  if (!resp.ok) throw new Error('Failed to search users');
  return resp.json();
}

// Отправить заявку в друзья
export async function sendFriendRequest(userId: string) {
  const resp = await fetch(`${API_BASE}/friend-requests`, {
    method: 'POST',
    headers: getHeaders(),
    body: JSON.stringify({ userId }),
  });
  if (!resp.ok) throw new Error('Failed to send friend request');
  return resp.json();
}

// Получить заявки в друзья
export async function getPendingRequests(): Promise<User[]> {
  const resp = await fetch(`${API_BASE}/friend-requests/pending`, {
    headers: getHeaders(),
  });
  if (!resp.ok) throw new Error('Failed to fetch pending requests');
  return resp.json();
}

// Ответить на заявку
export async function respondToFriendRequest(requestId: string, accept: boolean) {
  const resp = await fetch(`${API_BASE}/friend-requests/respond`, {
    method: 'POST',
    headers: getHeaders(),
    body: JSON.stringify({ requestId, accept }),
  });
  if (!resp.ok) throw new Error('Failed to respond to friend request');
  return resp.json();
}

export interface DeviceBundle {
  deviceId: string;
  identityKey: string;
  signedPreKeyId: number;
  signedPreKeyPublic: string;
  signedPreKeySig: string;
  registrationId: number;
  oneTimeKeys: { keyId: number; publicKey: string }[];
}

export interface KeysBundleResponse {
  devices: DeviceBundle[];
}

export async function fetchKeysBundle(userId: string): Promise<KeysBundleResponse> {
  const resp = await fetch(`${API_BASE}/keys/${userId}`, {
    headers: getHeaders(),
  });
  if (!resp.ok) throw new Error(`Failed to fetch keys for ${userId}: ${resp.status}`);
  return resp.json();
}

// Получить информацию о пользователе (для имён в чатах)
export async function fetchUserInfo(userId: string): Promise<User> {
  const resp = await fetch(`${API_BASE}/users/${userId}/profile`, {
    headers: getHeaders(),
  });
  if (!resp.ok) throw new Error('Failed to fetch user info');
  return resp.json();
}