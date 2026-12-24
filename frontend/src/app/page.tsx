"use client";

import { useState, useEffect, useRef } from "react";
import { supabase } from "@/lib/supabase";
import { healDeadSessionIfNeeded } from "@/lib/api";
import MobileLayout from "@/components/MobileLayout";
import ChatScreen from "@/components/ChatScreen";
import LessonsScreen from "@/components/LessonsScreen";
import EnvioScreen from "@/components/EnvioScreen";
import HistoryScreen from "@/components/HistoryScreen";
import LoginScreen from "@/components/LoginScreen";
import TeacherDashboard from "@/components/TeacherDashboard";

export default function Home() {
  const [session, setSession] = useState<any>(null);
  const [profile, setProfile] = useState<any>(null);
  const [teacherId, setTeacherId] = useState<string | null>(null);
  const [loadingProfile, setLoadingProfile] = useState(false);
  const [loadingTeacherId, setLoadingTeacherId] = useState(false);
  const [theme, setTheme] = useState("dark"); // Initialize with default
  const [themeLoaded, setThemeLoaded] = useState(false); // To track when we get theme from localStorage

  const currentUserIdRef = useRef<string | null>(null);

  // Computed loading state: true if any of the loading states are true
  const loading = loadingProfile || loadingTeacherId;

  // Load theme from localStorage on mount
  useEffect(() => {
    const savedTheme = localStorage.getItem("app_theme") || "dark";
    setTheme(savedTheme);
    setThemeLoaded(true);
  }, []);

  // Apply theme on mount and when theme changes (applies to both teacher and student)
  useEffect(() => {
    if (!themeLoaded) return; // Don't apply until we have the saved theme
    localStorage.setItem("app_theme", theme);
    
    // Set CSS variables that are actually used in globals.css
    if (theme === "light") {
      document.documentElement.style.setProperty('--background', '#ffffff');
      document.documentElement.style.setProperty('--foreground', '#000000');
      document.documentElement.style.setProperty('--surface', '#f0f0f0');
      document.documentElement.style.setProperty('--text-secondary', '#666666');
    } else if (theme === "neon") {
      document.documentElement.style.setProperty('--background', '#0a0a0a');
      document.documentElement.style.setProperty('--foreground', '#ffffff');
      document.documentElement.style.setProperty('--surface', '#1a1a2e');
      document.documentElement.style.setProperty('--text-secondary', '#8888ff');
    } else {
      // Dark default
      document.documentElement.style.setProperty('--background', '#0A0A0A');
      document.documentElement.style.setProperty('--foreground', '#ffffff');
      document.documentElement.style.setProperty('--surface', '#1A1A1A');
      document.documentElement.style.setProperty('--text-secondary', '#888888');
    }
  }, [theme, themeLoaded]);

  const fetchTeacherId = async () => {
    setLoadingTeacherId(true);
    const { data, error } = await supabase
      .from('profiles')
      .select('id')
      .eq('role', 'teacher')
      .limit(1)
      .single();
    
    if (error) {
      console.error("Erro ao buscar ID do professor:", error);
      // Usa o ID fixo como fallback
      setTeacherId('54268554-9b11-4986-9c02-c1637b0863fc');
    } else {
      // Se encontrar o perfil, usa o ID do banco, senão usa o fixo
      setTeacherId(data?.id || '54268554-9b11-4986-9c02-c1637b0863fc');
    }
    setLoadingTeacherId(false);
  };

  useEffect(() => {
    const fetchProfile = async (userId: string) => {
      setLoadingProfile(true);
      console.log("🔍 Iniciando busca de perfil para:", userId);
      
      const { data, error, status } = await supabase
        .from('profiles')
        .select('*')
        .eq('id', userId)
        .single();
      
      if (error) {
        console.error("❌ Erro detalhado ao buscar perfil:", {
          code: error.code,
          message: error.message,
          details: error.details,
          hint: error.hint,
          status: status
        });
        
        if (error.code === '42501') {
          console.warn("💡 Dica: O erro 42501 indica que o RLS está bloqueando o acesso. Verifique as policies no Supabase.");
        } else if (error.code === 'PGRST116') {
          console.warn("💡 Dica: Perfil não encontrado. Verifique se existe uma linha na tabela 'profiles' com este ID.");
        }
      } else {
        console.log("✅ Perfil recuperado com sucesso:", data);
        console.log("👤 Role do usuário:", data?.role);
      }
      
      setProfile(data);
      currentUserIdRef.current = userId;
      setLoadingProfile(false);
    };

    const doFullLoad = (sess: any) => {
      if (sess) {
        fetchProfile(sess.user.id);
        fetchTeacherId();
      }
    };

    supabase.auth.getSession().then(({ data: { session } }) => {
      setSession(session);
      doFullLoad(session);
    });

    // Auto-limpeza: se a sessao guardada estiver morta (refresh token invalido),
    // apaga os tokens locais uma vez para o erro nao repetir a cada abertura.
    healDeadSessionIfNeeded().catch(() => {});

    const {
      data: { subscription },
    } = supabase.auth.onAuthStateChange((event, session) => {
      console.log(`🔐 Auth event: ${event}`);
      setSession(session);

      if (session) {
        const incomingId = session.user.id;
        const sameUser = currentUserIdRef.current && currentUserIdRef.current === incomingId;

        if (sameUser) {
          console.log(`✅ Mesmo usuário (${incomingId}), pulando fetch de perfil/teacherId para evitar remount.`);
          return;
        }

        doFullLoad(session);
      } else {
        currentUserIdRef.current = null;
        setProfile(null);
        setTeacherId(null);
      }
    });

    return () => subscription.unsubscribe();
  }, []);

  if (loading) {
    return (
      <div className="fixed inset-0 bg-[#0A0A0A] flex items-center justify-center">
        <div className="w-12 h-12 border-4 border-[#00C853] border-t-transparent rounded-full animate-spin" />
      </div>
    );
  }

  if (!session) {
    return <LoginScreen />;
  }

  // Caso o perfil não seja encontrado ou haja erro de permissão
  if (!profile && !loading) {
    return (
      <div className="fixed inset-0 bg-[#0A0A0A] flex flex-col items-center justify-center p-6 text-center">
        <div className="text-red-500 mb-4">⚠️</div>
        <h2 className="text-white text-xl font-bold mb-2">Erro de Perfil</h2>
        <p className="text-[#888888] mb-6 max-w-md">
          Não conseguimos carregar suas permissões. Verifique se seu usuário existe na tabela 'profiles' ou se o RLS está bloqueando o acesso.
        </p>
        <button 
          onClick={() => supabase.auth.signOut()}
          className="px-6 py-2 bg-[#1A1A1A] text-white rounded-lg border border-white/10"
        >
          Sair e tentar novamente
        </button>
      </div>
    );
  }

  console.log("Current session user ID:", session.user.id);
  console.log("Current profile role for rendering:", profile?.role);

  // Redirecionamento baseado no role
  if (profile?.role === 'teacher') {
    console.log("Rendering TeacherDashboard...");
    return <TeacherDashboard />;
  }

  // Wait for teacherId to be loaded
  if (!teacherId && !loading) {
    return (
      <div className="fixed inset-0 bg-[#0A0A0A] flex flex-col items-center justify-center p-6 text-center">
        <div className="text-yellow-500 mb-4">⚠️</div>
        <h2 className="text-white text-xl font-bold mb-2">Aguardando professor</h2>
        <p className="text-[#888888]">
          Não foi encontrado um professor no sistema. Verifique a tabela profiles.
        </p>
      </div>
    );
  }

  console.log("Rendering Student MobileLayout...");

  const user = session.user;
  const mockUser = { 
    id: user.id, 
    name: profile?.full_name || user.email?.split('@')[0], 
    role: profile?.role || "student", 
    instrument: profile?.instrument || "Guitarra" 
  };
  
  const MOCK_LESSONS = [
    { id: "l1", title: "Acordes Básicos", is_locked: false, is_completed: true, video_url: "https://example.com/video1.mp4" },
    { id: "l2", title: "Escala Pentatônica", is_locked: false, is_completed: false, video_url: "https://example.com/video2.mp4" },
    { id: "l3", title: "Riffs Famosos", is_locked: true, is_completed: false },
    { id: "l4", title: "Teoria Musical", is_locked: true, is_completed: false },
  ];

  return (
    <main className="h-full w-full min-h-0">
      <MobileLayout
        hasChatNotification={true}
        onLogout={() => supabase.auth.signOut()}
        userId={mockUser.id}
        chat={teacherId ? <ChatScreen userId={mockUser.id} receiverId={teacherId} /> : null}
        aulas={
          <div className="relative flex-1 min-h-0 h-full w-full overflow-hidden">
            <LessonsScreen
              studentName={mockUser.name}
              instrument={mockUser.instrument}
            />
          </div>
        }
        envio={<EnvioScreen studentId={mockUser.id} />}
        historico={<HistoryScreen studentId={mockUser.id} />}
      />
    </main>
  );
}
