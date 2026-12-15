import React, { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react';
import { useAuth } from './AuthContext';
import {
  listNotifications,
  sendTypingSignal,
  subscribeUserConversations,
  subscribeUserNotifications,
} from '../lib/firestoreDb';
import type { ChatMessage, NotificationItem } from '../shared/types';

type EventHandler = (event: { type: string; payload: any }) => void;

interface RealtimeContextValue {
  unreadNotifications: number;
  notifications: NotificationItem[];
  refreshNotifications: () => Promise<void>;
  subscribe: (fn: EventHandler) => () => void;
  sendTyping: (conversationId: string) => void;
}

const RealtimeContext = createContext<RealtimeContextValue>({
  unreadNotifications: 0,
  notifications: [],
  refreshNotifications: async () => {},
  subscribe: () => () => {},
  sendTyping: () => {},
});

export function RealtimeProvider({ children }: { children: React.ReactNode }) {
  const { firebaseUser, profile, profileError } = useAuth();
  const [notifications, setNotifications] = useState<NotificationItem[]>([]);
  const [unreadNotifications, setUnreadNotifications] = useState(0);
  const listenersRef = useRef(new Set<EventHandler>());
  const lastTypingSentRef = useRef<number>(0);

  const refreshNotifications = useCallback(async () => {
    if (!firebaseUser || !profile || profileError) {
      setNotifications([]);
      setUnreadNotifications(0);
      return;
    }
    try {
      const data = await listNotifications();
      setNotifications(data.notifications);
      setUnreadNotifications(data.unreadCount);
    } catch {
      // Handled by Firestore error listener if permission fails
    }
  }, [firebaseUser, profile, profileError]);

  useEffect(() => {
    if (!firebaseUser || !profile || profileError) {
      setNotifications([]);
      setUnreadNotifications(0);
      return;
    }

    const unsubNotifs = subscribeUserNotifications(firebaseUser.uid, (items, unread) => {
      setNotifications(items);
      setUnreadNotifications(unread);
    });

    const unsubConvs = subscribeUserConversations(firebaseUser.uid, () => {
      for (const fn of listenersRef.current) {
        fn({ type: 'conversations:updated', payload: {} });
      }
    });

    return () => {
      unsubNotifs();
      unsubConvs();
    };
  }, [firebaseUser, profile, profileError]);

  const subscribe = useCallback((fn: EventHandler) => {
    listenersRef.current.add(fn);
    return () => {
      listenersRef.current.delete(fn);
    };
  }, []);

  const sendTyping = useCallback(
    (conversationId: string) => {
      if (!firebaseUser) return;
      const now = Date.now();
      if (now - lastTypingSentRef.current < 2500) return;
      lastTypingSentRef.current = now;
      void sendTypingSignal(conversationId, firebaseUser.uid);
    },
    [firebaseUser],
  );

  return (
    <RealtimeContext.Provider
      value={{
        unreadNotifications,
        notifications,
        refreshNotifications,
        subscribe,
        sendTyping,
      }}
    >
      {children}
    </RealtimeContext.Provider>
  );
}

export function useRealtime() {
  return useContext(RealtimeContext);
}

export type { ChatMessage };
