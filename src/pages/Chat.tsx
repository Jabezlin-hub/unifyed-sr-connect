import { useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import { supabase } from "@/integrations/supabase/client";
import { User } from "@supabase/supabase-js";
import ChatSidebar from "@/components/chat/ChatSidebar";
import ChatWindow from "@/components/chat/ChatWindow";
import { SidebarProvider } from "@/components/ui/sidebar";

const Chat = () => {
  const [user, setUser] = useState<User | null>(null);
  const [selectedRoomId, setSelectedRoomId] = useState<string>("");
  const navigate = useNavigate();

  useEffect(() => {
    supabase.auth.getSession().then(({ data: { session } }) => {
      if (!session) {
        navigate("/auth");
      } else {
        setUser(session.user);
        updateOnlineStatus(session.user.id, true);
      }
    });

    const { data: { subscription } } = supabase.auth.onAuthStateChange((event, session) => {
      if (!session) {
        navigate("/auth");
      } else {
        setUser(session.user);
        if (event === "SIGNED_IN") {
          updateOnlineStatus(session.user.id, true);
        }
      }
    });

    const handleBeforeUnload = () => {
      if (user) {
        updateOnlineStatus(user.id, false);
      }
    };

    window.addEventListener("beforeunload", handleBeforeUnload);

    return () => {
      subscription.unsubscribe();
      window.removeEventListener("beforeunload", handleBeforeUnload);
      if (user) {
        updateOnlineStatus(user.id, false);
      }
    };
  }, [navigate, user]);

  const updateOnlineStatus = async (userId: string, isOnline: boolean) => {
    await supabase
      .from("profiles")
      .update({ is_online: isOnline })
      .eq("id", userId);
  };

  if (!user) {
    return null;
  }

  return (
    <SidebarProvider>
      <div className="min-h-screen w-full flex">
        <ChatSidebar
          userId={user.id}
          selectedRoomId={selectedRoomId}
          onRoomSelect={setSelectedRoomId}
        />
        <ChatWindow
          userId={user.id}
          roomId={selectedRoomId}
        />
      </div>
    </SidebarProvider>
  );
};

export default Chat;
