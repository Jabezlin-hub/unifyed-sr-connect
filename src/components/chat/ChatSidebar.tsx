import { useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import { supabase } from "@/integrations/supabase/client";
import { Sidebar, SidebarContent, SidebarHeader, SidebarMenu, SidebarMenuItem, SidebarMenuButton, SidebarFooter } from "@/components/ui/sidebar";
import { Button } from "@/components/ui/button";
import { MessageSquare, LogOut, User, Hash } from "lucide-react";
import { Badge } from "@/components/ui/badge";

interface Room {
  id: string;
  name: string;
  description: string | null;
}

interface ChatSidebarProps {
  userId: string;
  selectedRoomId: string;
  onRoomSelect: (roomId: string) => void;
}

const ChatSidebar = ({ userId, selectedRoomId, onRoomSelect }: ChatSidebarProps) => {
  const [rooms, setRooms] = useState<Room[]>([]);
  const [unreadCounts, setUnreadCounts] = useState<Record<string, number>>({});
  const navigate = useNavigate();

  useEffect(() => {
    fetchRooms();
    const channel = supabase
      .channel("messages-changes")
      .on("postgres_changes", { event: "*", schema: "public", table: "messages" }, () => {
        updateUnreadCounts();
      })
      .subscribe();

    return () => {
      supabase.removeChannel(channel);
    };
  }, []);

  const fetchRooms = async () => {
    const { data } = await supabase
      .from("rooms")
      .select("*")
      .order("name");
    
    if (data) {
      setRooms(data);
      if (data.length > 0 && !selectedRoomId) {
        onRoomSelect(data[0].id);
      }
    }
  };

  const updateUnreadCounts = async () => {
    // This is a simplified version - you could track last read message per room
    const counts: Record<string, number> = {};
    for (const room of rooms) {
      const { count } = await supabase
        .from("messages")
        .select("*", { count: "exact", head: true })
        .eq("room_id", room.id);
      counts[room.id] = count || 0;
    }
    setUnreadCounts(counts);
  };

  const handleSignOut = async () => {
    await supabase
      .from("profiles")
      .update({ is_online: false })
      .eq("id", userId);
    await supabase.auth.signOut();
    navigate("/auth");
  };

  return (
    <Sidebar className="border-r">
      <SidebarHeader className="border-b p-4">
        <div className="flex items-center gap-2">
          <MessageSquare className="h-6 w-6" />
          <h1 className="text-xl font-bold">Unifyed</h1>
        </div>
      </SidebarHeader>
      
      <SidebarContent className="p-2">
        <SidebarMenu>
          {rooms.map((room) => (
            <SidebarMenuItem key={room.id}>
              <SidebarMenuButton
                onClick={() => onRoomSelect(room.id)}
                isActive={selectedRoomId === room.id}
                className="w-full justify-between"
              >
                <div className="flex items-center gap-2">
                  <Hash className="h-4 w-4" />
                  <span>{room.name}</span>
                </div>
                {unreadCounts[room.id] > 0 && (
                  <Badge variant="secondary" className="ml-auto">
                    {unreadCounts[room.id]}
                  </Badge>
                )}
              </SidebarMenuButton>
            </SidebarMenuItem>
          ))}
        </SidebarMenu>
      </SidebarContent>

      <SidebarFooter className="border-t p-2">
        <Button
          variant="ghost"
          className="w-full justify-start"
          onClick={() => navigate("/profile")}
        >
          <User className="h-4 w-4 mr-2" />
          Profile
        </Button>
        <Button
          variant="ghost"
          className="w-full justify-start"
          onClick={handleSignOut}
        >
          <LogOut className="h-4 w-4 mr-2" />
          Sign Out
        </Button>
      </SidebarFooter>
    </Sidebar>
  );
};

export default ChatSidebar;
