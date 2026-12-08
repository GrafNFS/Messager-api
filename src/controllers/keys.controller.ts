import { Response } from 'express';
import { PrismaClient } from '@prisma/client';
import { AuthRequest } from '../middleware/auth';

const prisma = new PrismaClient();

const deviceIdToInt = (deviceId: string): number => {
  const n = parseInt(deviceId, 10);
  if (!isNaN(n)) return n;
  let hash = 0;
  for (let i = 0; i < deviceId.length; i++) {
    hash = (hash * 31 + deviceId.charCodeAt(i)) & 0x7FFFFFFF;
  }
  return (hash % 16383) + 1;
};

// Загрузка публичных ключей (libsodium: X25519)
export const uploadKeys = async (req: AuthRequest, res: Response) => {
  try {
    const userId = req.user!.id;
    const deviceId = String(req.body.deviceId || '1');
    const { identityKey, preKey, preKeyId } = req.body;

    if (!identityKey || !preKey) {
      return res.status(400).json({ error: 'Missing identityKey or preKey' });
    }

    await prisma.deviceKeys.upsert({
      where: { userId_deviceId: { userId, deviceId } },
      update: { identityKey, preKey, preKeyId: preKeyId || 1 },
      create: { userId, deviceId, identityKey, preKey, preKeyId: preKeyId || 1 },
    });

    res.json({ success: true });
  } catch (error) {
    console.error('Upload keys error:', error);
    res.status(500).json({ error: 'Failed to upload keys' });
  }
};

// Получение публичных ключей всех устройств пользователя
export const getDevicesBundle = async (req: AuthRequest, res: Response) => {
  try {
    const userId = req.params.userId as string;
    const devices = await prisma.deviceKeys.findMany({
      where: { userId },
      select: { deviceId: true, identityKey: true, preKey: true, preKeyId: true },
    });
    res.json({ devices });
  } catch (error) {
    res.status(500).json({ error: 'Failed to fetch keys' });
  }
};

// Только identity key (для верификации)
export const getIdentityKey = async (req: AuthRequest, res: Response) => {
  try {
    const userId = req.params.userId as string;
    const deviceId = req.query.deviceId as string; // '5158' или 'web-e154570e...'
    
    const dk = await prisma.deviceKeys.findFirst({
      where: { 
        userId,
        deviceId: deviceId || undefined // точное совпадение
      },
      select: { identityKey: true },
    });
    
    if (!dk) return res.status(404).json({ error: 'Keys not found' });
    res.json({ identityKey: dk.identityKey });
  } catch (error) {
    res.status(500).json({ error: 'Failed' });
  }
};

export const getRemainingPreKeys = async (req: AuthRequest, res: Response) => {
  res.json({ remaining: 0, deviceId: '1' });
};

export const uploadOneTimeKeys = async (req: AuthRequest, res: Response) => {
  res.json({ success: true, remaining: 0 });
};