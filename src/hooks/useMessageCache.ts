import { useState, useCallback, useRef } from "react";

interface Message {
  id: string;
  content: string;
  created_at: string;
  is_pinned: boolean;
  user_id: string;
  media_url?: string;
  media_type?: string;
  profiles: {
    display_name: string;
    year: string;
    department: string;
    is_online: boolean;
  };
}

interface MessageCache {
  [roomId: string]: Message[];
}

export const useMessageCache = () => {
  const [cache, setCache] = useState<MessageCache>({});
  const fetchingRef = useRef<Set<string>>(new Set());

  const getCachedMessages = useCallback((roomId: string): Message[] | null => {
    return cache[roomId] || null;
  }, [cache]);

  const setCachedMessages = useCallback((roomId: string, messages: Message[]) => {
    setCache((prev) => ({
      ...prev,
      [roomId]: messages,
    }));
  }, []);

  const updateCachedMessage = useCallback((roomId: string, newMessage: Message) => {
    setCache((prev) => ({
      ...prev,
      [roomId]: [...(prev[roomId] || []), newMessage],
    }));
  }, []);

  const isFetching = useCallback((roomId: string): boolean => {
    return fetchingRef.current.has(roomId);
  }, []);

  const setFetching = useCallback((roomId: string, fetching: boolean) => {
    if (fetching) {
      fetchingRef.current.add(roomId);
    } else {
      fetchingRef.current.delete(roomId);
    }
  }, []);

  return {
    getCachedMessages,
    setCachedMessages,
    updateCachedMessage,
    isFetching,
    setFetching,
  };
};
