import { useEffect, useState, useRef } from "react";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { ScrollArea } from "@/components/ui/scroll-area";
import { Send, Pin } from "lucide-react";
import { useToast } from "@/hooks/use-toast";
import { Avatar, AvatarFallback } from "@/components/ui/avatar";
import { Badge } from "@/components/ui/badge";
import { formatDistanceToNow } from "date-fns";

interface Message {
  id: string;
  content: string;
  created_at: string;
  is_pinned: boolean;
  user_id: string;
  profiles: {
    display_name: string;
    year: string;
    department: string;
    is_online: boolean;
  };
}

interface ChatWindowProps {
  userId: string;
  roomId: string;
}

const ChatWindow = ({ userId, roomId }: ChatWindowProps) => {
  const [messages, setMessages] = useState<Message[]>([]);
  const [newMessage, setNewMessage] = useState("");
  const [roomName, setRoomName] = useState("");
  const [loading, setLoading] = useState(false);
  const scrollRef = useRef<HTMLDivElement>(null);
  const { toast } = useToast();

  useEffect(() => {
    if (roomId) {
      fetchRoom();
      fetchMessages();
      subscribeToMessages();
    }
  }, [roomId]);

  useEffect(() => {
    scrollToBottom();
  }, [messages]);

  const fetchRoom = async () => {
    const { data } = await supabase
      .from("rooms")
      .select("name")
      .eq("id", roomId)
      .single();
    
    if (data) {
      setRoomName(data.name);
    }
  };

  const fetchMessages = async () => {
    const { data } = await supabase
      .from("messages")
      .select(`
        *,
        profiles(display_name, year, department, is_online)
      `)
      .eq("room_id", roomId)
      .order("created_at", { ascending: true });
    
    if (data) {
      setMessages(data as Message[]);
    }
  };

  const subscribeToMessages = () => {
    const channel = supabase
      .channel(`room-${roomId}`)
      .on(
        "postgres_changes",
        {
          event: "INSERT",
          schema: "public",
          table: "messages",
          filter: `room_id=eq.${roomId}`,
        },
        async (payload) => {
          const { data: newMsg } = await supabase
            .from("messages")
            .select(`
              *,
              profiles(display_name, year, department, is_online)
            `)
            .eq("id", payload.new.id)
            .single();
          
          if (newMsg) {
            setMessages((prev) => [...prev, newMsg as Message]);
          }
        }
      )
      .subscribe();

    return () => {
      supabase.removeChannel(channel);
    };
  };

  const scrollToBottom = () => {
    if (scrollRef.current) {
      scrollRef.current.scrollIntoView({ behavior: "smooth" });
    }
  };

  const handleSendMessage = async (e: React.FormEvent) => {
    e.preventDefault();
    
    if (!newMessage.trim()) return;

    setLoading(true);

    const { error } = await supabase
      .from("messages")
      .insert({
        room_id: roomId,
        user_id: userId,
        content: newMessage.trim(),
      });

    if (error) {
      toast({
        title: "Failed to send message",
        description: error.message,
        variant: "destructive",
      });
    } else {
      setNewMessage("");
    }

    setLoading(false);
  };

  const handlePinMessage = async (messageId: string, currentPinStatus: boolean) => {
    const { error } = await supabase
      .from("messages")
      .update({ is_pinned: !currentPinStatus })
      .eq("id", messageId);

    if (error) {
      toast({
        title: "Failed to pin message",
        description: error.message,
        variant: "destructive",
      });
    } else {
      setMessages((prev) =>
        prev.map((msg) =>
          msg.id === messageId ? { ...msg, is_pinned: !currentPinStatus } : msg
        )
      );
      toast({
        title: currentPinStatus ? "Message unpinned" : "Message pinned",
      });
    }
  };

  if (!roomId) {
    return (
      <div className="flex-1 flex items-center justify-center">
        <p className="text-muted-foreground">Select a room to start chatting</p>
      </div>
    );
  }

  const pinnedMessages = messages.filter((msg) => msg.is_pinned);
  const regularMessages = messages.filter((msg) => !msg.is_pinned);

  return (
    <div className="flex-1 flex flex-col h-screen">
      <div className="border-b p-4 bg-card">
        <h2 className="text-xl font-semibold">#{roomName}</h2>
      </div>

      {pinnedMessages.length > 0 && (
        <div className="border-b bg-accent/10 p-2 space-y-2">
          {pinnedMessages.map((msg) => (
            <div key={msg.id} className="flex items-start gap-2 text-sm">
              <Pin className="h-4 w-4 text-accent mt-1" />
              <div className="flex-1">
                <span className="font-medium">{msg.profiles.display_name}: </span>
                <span>{msg.content}</span>
              </div>
            </div>
          ))}
        </div>
      )}

      <ScrollArea className="flex-1 p-4">
        <div className="space-y-4">
          {regularMessages.map((msg) => (
            <div key={msg.id} className="flex items-start gap-3 group">
              <Avatar className="h-10 w-10">
                <AvatarFallback className="bg-primary text-primary-foreground">
                  {msg.profiles.display_name.charAt(0).toUpperCase()}
                </AvatarFallback>
              </Avatar>
              <div className="flex-1 space-y-1">
                <div className="flex items-center gap-2">
                  <span className="font-semibold">{msg.profiles.display_name}</span>
                  <Badge variant="secondary" className="text-xs">
                    {msg.profiles.year}
                  </Badge>
                  {msg.profiles.is_online && (
                    <div className="w-2 h-2 rounded-full bg-online" />
                  )}
                  <span className="text-xs text-muted-foreground">
                    {formatDistanceToNow(new Date(msg.created_at), { addSuffix: true })}
                  </span>
                  {roomName === "Ask Seniors" && (
                    <Button
                      variant="ghost"
                      size="icon"
                      className="h-6 w-6 opacity-0 group-hover:opacity-100 transition-opacity"
                      onClick={() => handlePinMessage(msg.id, msg.is_pinned)}
                    >
                      <Pin className="h-3 w-3" />
                    </Button>
                  )}
                </div>
                <p className="text-sm">{msg.content}</p>
              </div>
            </div>
          ))}
          <div ref={scrollRef} />
        </div>
      </ScrollArea>

      <form onSubmit={handleSendMessage} className="border-t p-4 flex gap-2">
        <Input
          value={newMessage}
          onChange={(e) => setNewMessage(e.target.value)}
          placeholder={`Message #${roomName}`}
          disabled={loading}
          className="flex-1"
        />
        <Button type="submit" disabled={loading || !newMessage.trim()}>
          <Send className="h-4 w-4" />
        </Button>
      </form>
    </div>
  );
};

export default ChatWindow;
