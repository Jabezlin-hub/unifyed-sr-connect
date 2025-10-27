import { useEffect, useState, useRef, useMemo, useCallback } from "react";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { ScrollArea } from "@/components/ui/scroll-area";
import { Send, Pin, Image as ImageIcon, X } from "lucide-react";
import { useToast } from "@/hooks/use-toast";
import { Avatar, AvatarFallback } from "@/components/ui/avatar";
import { Badge } from "@/components/ui/badge";
import { Progress } from "@/components/ui/progress";
import { formatDistanceToNow } from "date-fns";
import imageCompression from "browser-image-compression";
import { useMessageCache } from "@/hooks/useMessageCache";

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

interface ChatWindowProps {
  userId: string;
  roomId: string;
}

const ChatWindow = ({ userId, roomId }: ChatWindowProps) => {
  const [messages, setMessages] = useState<Message[]>([]);
  const [newMessage, setNewMessage] = useState("");
  const [roomName, setRoomName] = useState("");
  const [loading, setLoading] = useState(false);
  const [selectedImage, setSelectedImage] = useState<File | null>(null);
  const [imagePreview, setImagePreview] = useState<string | null>(null);
  const [uploadProgress, setUploadProgress] = useState<number>(0);
  const scrollRef = useRef<HTMLDivElement>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const { toast } = useToast();
  const messageCache = useMessageCache();

  useEffect(() => {
    if (roomId) {
      fetchRoom();
      
      // Check cache first for instant rendering
      const cachedMessages = messageCache.getCachedMessages(roomId);
      if (cachedMessages) {
        setMessages(cachedMessages);
      }
      
      // Fetch fresh messages in background
      if (!messageCache.isFetching(roomId)) {
        fetchMessages();
      }
      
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

  const fetchMessages = useCallback(async () => {
    messageCache.setFetching(roomId, true);
    
    const { data } = await supabase
      .from("messages")
      .select(`
        *,
        profiles(display_name, year, department, is_online)
      `)
      .eq("room_id", roomId)
      .order("created_at", { ascending: true });
    
    if (data) {
      const msgs = data as Message[];
      setMessages(msgs);
      messageCache.setCachedMessages(roomId, msgs);
    }
    
    messageCache.setFetching(roomId, false);
  }, [roomId, messageCache]);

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
            const msg = newMsg as Message;
            setMessages((prev) => [...prev, msg]);
            messageCache.updateCachedMessage(roomId, msg);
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

  const handleImageSelect = useCallback((e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (file && file.type.startsWith("image/")) {
      setSelectedImage(file);
      setImagePreview(URL.createObjectURL(file));
    }
  }, []);

  const handleRemoveImage = useCallback(() => {
    setSelectedImage(null);
    setImagePreview(null);
    setUploadProgress(0);
    if (fileInputRef.current) {
      fileInputRef.current.value = "";
    }
  }, []);

  const uploadImage = useCallback(async (file: File): Promise<string | null> => {
    try {
      setUploadProgress(10);
      
      // Compress image
      const options = {
        maxSizeMB: 1,
        maxWidthOrHeight: 1920,
        useWebWorker: true,
      };
      const compressedFile = await imageCompression(file, options);
      setUploadProgress(40);

      // Upload to Supabase Storage
      const fileExt = compressedFile.name.split(".").pop();
      const fileName = `${userId}/${Date.now()}.${fileExt}`;
      
      const { data, error } = await supabase.storage
        .from("chat-media")
        .upload(fileName, compressedFile);

      setUploadProgress(80);

      if (error) throw error;

      // Get public URL
      const { data: { publicUrl } } = supabase.storage
        .from("chat-media")
        .getPublicUrl(data.path);

      setUploadProgress(100);
      return publicUrl;
    } catch (error) {
      console.error("Error uploading image:", error);
      toast({
        title: "Failed to upload image",
        description: error instanceof Error ? error.message : "Unknown error",
        variant: "destructive",
      });
      return null;
    }
  }, [userId, toast]);

  const handleSendMessage = useCallback(async (e: React.FormEvent) => {
    e.preventDefault();
    
    if (!newMessage.trim() && !selectedImage) return;

    setLoading(true);

    let mediaUrl: string | null = null;
    let mediaType: string | null = null;

    // Upload image if selected
    if (selectedImage) {
      mediaUrl = await uploadImage(selectedImage);
      if (!mediaUrl) {
        setLoading(false);
        return;
      }
      mediaType = "image";
    }

    const { error } = await supabase
      .from("messages")
      .insert({
        room_id: roomId,
        user_id: userId,
        content: newMessage.trim() || "(sent an image)",
        media_url: mediaUrl,
        media_type: mediaType,
      });

    if (error) {
      toast({
        title: "Failed to send message",
        description: error.message,
        variant: "destructive",
      });
    } else {
      setNewMessage("");
      handleRemoveImage();
    }

    setLoading(false);
  }, [newMessage, selectedImage, roomId, userId, uploadImage, handleRemoveImage, toast]);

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

  // Memoize filtered messages to debounce re-renders
  const { pinnedMessages, regularMessages } = useMemo(() => {
    return {
      pinnedMessages: messages.filter((msg) => msg.is_pinned),
      regularMessages: messages.filter((msg) => !msg.is_pinned),
    };
  }, [messages]);

  if (!roomId) {
    return (
      <div className="flex-1 flex items-center justify-center">
        <p className="text-muted-foreground">Select a room to start chatting</p>
      </div>
    );
  }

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
                 {msg.media_url && msg.media_type === "image" && (
                   <img
                     src={msg.media_url}
                     alt="Uploaded image"
                     loading="lazy"
                     className="mt-2 max-w-sm rounded-lg border"
                     onError={(e) => {
                       e.currentTarget.style.display = "none";
                     }}
                   />
                 )}
              </div>
            </div>
          ))}
          <div ref={scrollRef} />
        </div>
      </ScrollArea>

      <div className="border-t">
        {imagePreview && (
          <div className="p-4 border-b bg-accent/5">
            <div className="relative inline-block">
              <img
                src={imagePreview}
                alt="Preview"
                className="max-h-32 rounded-lg border"
              />
              <Button
                variant="destructive"
                size="icon"
                className="absolute -top-2 -right-2 h-6 w-6 rounded-full"
                onClick={handleRemoveImage}
              >
                <X className="h-3 w-3" />
              </Button>
            </div>
            {uploadProgress > 0 && uploadProgress < 100 && (
              <Progress value={uploadProgress} className="mt-2" />
            )}
          </div>
        )}
        
        <form onSubmit={handleSendMessage} className="p-4 flex gap-2">
          <input
            ref={fileInputRef}
            type="file"
            accept="image/*"
            onChange={handleImageSelect}
            className="hidden"
          />
          <Button
            type="button"
            variant="outline"
            size="icon"
            onClick={() => fileInputRef.current?.click()}
            disabled={loading}
          >
            <ImageIcon className="h-4 w-4" />
          </Button>
          <Input
            value={newMessage}
            onChange={(e) => setNewMessage(e.target.value)}
            placeholder={`Message #${roomName}`}
            disabled={loading}
            className="flex-1"
          />
          <Button type="submit" disabled={loading || (!newMessage.trim() && !selectedImage)}>
            <Send className="h-4 w-4" />
          </Button>
        </form>
      </div>
    </div>
  );
};

export default ChatWindow;
