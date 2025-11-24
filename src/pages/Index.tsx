import { useState, useEffect } from "react";
import { useNavigate } from "react-router-dom";
import { supabase } from "@/integrations/supabase/client";
import { toast } from "sonner";
import type { Session, User } from "@supabase/supabase-js";
import { InstanceCard } from "@/components/InstanceCard";
import { CreateInstanceDialog } from "@/components/CreateInstanceDialog";
import { QRCodeDialog } from "@/components/QRCodeDialog";
import { Loader2, RefreshCw, LogOut, Shield } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";

interface Instance {
  id: string;
  name: string;
  connectionStatus: string;
  number?: string;
  profileName?: string;
  profilePicUrl?: string;
}

const Index = () => {
  const navigate = useNavigate();
  const [user, setUser] = useState<User | null>(null);
  const [session, setSession] = useState<Session | null>(null);
  const [userRole, setUserRole] = useState<string | null>(null);
  const [instances, setInstances] = useState<Instance[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [qrCodeDialog, setQrCodeDialog] = useState({ open: false, qrCode: null as string | null, instanceName: "" });

  useEffect(() => {
    let isMounted = true;

    // Set up auth state listener
    const { data: { subscription } } = supabase.auth.onAuthStateChange(
      (event, session) => {
        console.log('[Index] Auth state changed:', event, session?.user?.id);
        
        if (!isMounted) return;
        
        setSession(session);
        setUser(session?.user ?? null);
        
        if (!session) {
          console.log('[Index] No session, redirecting to /auth');
          navigate("/auth");
        }
      }
    );

    // Check for existing session
    supabase.auth.getSession().then(({ data: { session } }) => {
      console.log('[Index] Initial session check:', session?.user?.id);
      
      if (!isMounted) return;
      
      setSession(session);
      setUser(session?.user ?? null);
      
      if (!session) {
        console.log('[Index] No initial session, redirecting to /auth');
        navigate("/auth");
      }
    });

    return () => {
      isMounted = false;
      subscription.unsubscribe();
    };
  }, [navigate]);

  useEffect(() => {
    if (user) {
      fetchUserRole();
    }
  }, [user]);

  useEffect(() => {
    if (!userRole) return;
    
    console.log('[Index] Role loaded, processing:', userRole);
    
    if (userRole === 'admin') {
      console.log('[Index] Admin detected, redirecting to /admin');
      navigate('/admin');
    } else if (userRole === 'client') {
      console.log('[Index] Client detected, fetching instances');
      fetchInstances();
    }
  }, [userRole, navigate]);

  // Realtime subscription for instances updates
  useEffect(() => {
    if (!user || userRole !== 'client') return;

    const channel = supabase
      .channel('instances-changes')
      .on(
        'postgres_changes',
        {
          event: '*',
          schema: 'public',
          table: 'instances',
          filter: `user_id=eq.${user.id}`
        },
        () => {
          console.log('Instance changed, refreshing...');
          fetchInstances();
        }
      )
      .subscribe();

    return () => {
      supabase.removeChannel(channel);
    };
  }, [user, userRole]);

  const fetchUserRole = async () => {
    if (!user) return;
    
    console.log('[Index] Fetching user role for:', user.id);
    
    try {
      const { data: isAdmin, error } = await supabase.rpc('has_role', {
        _user_id: user.id,
        _role: 'admin'
      });

      if (error) throw error;
      
      const role = isAdmin ? 'admin' : 'client';
      console.log('[Index] User role determined:', role);
      setUserRole(role);
    } catch (error) {
      console.error('[Index] Error fetching user role:', error);
      setUserRole('client');
    }
  };

  const fetchInstances = async () => {
    if (!user) return;
    
    setIsLoading(true);
    try {
      const { data, error } = await supabase.functions.invoke('evolution-api', {
        body: { 
          action: 'list',
          userId: user.id
        }
      });

      if (error) throw error;

      setInstances(data || []);
    } catch (error) {
      console.error('Error fetching instances:', error);
      toast.error('Erro ao carregar instâncias');
    } finally {
      setIsLoading(false);
    }
  };

  const handleCreateInstance = async (name: string) => {
    if (!user) return;
    
    try {
      const { data, error } = await supabase.functions.invoke('evolution-api', {
        body: { 
          action: 'create',
          instanceName: name,
          userId: user.id,
          qrcode: true
        }
      });

      if (error) throw error;
      
      if (data.qrcode?.base64) {
        setQrCodeDialog({
          open: true,
          qrCode: data.qrcode.base64,
          instanceName: name
        });
      }

      toast.success('Instância criada com sucesso!');
      fetchInstances();
    } catch (error) {
      console.error('Error creating instance:', error);
      toast.error('Erro ao criar instância');
    }
  };

  const handleConnect = async (instanceName: string) => {
    try {
      const { data, error } = await supabase.functions.invoke('evolution-api', {
        body: { 
          action: 'connect',
          instanceName
        }
      });

      if (error) throw error;

      console.log('Connect response:', data);

      if (data.base64) {
        setQrCodeDialog({
          open: true,
          qrCode: data.base64,
          instanceName
        });
      }

      toast.success('QR Code gerado!');
    } catch (error) {
      console.error('Error connecting instance:', error);
      toast.error('Erro ao conectar instância');
    }
  };

  const handleDisconnect = async (instanceName: string) => {
    try {
      const { data, error } = await supabase.functions.invoke('evolution-api', {
        body: { 
          action: 'logout',
          instanceName
        }
      });

      if (error) throw error;

      console.log('Disconnect response:', data);
      toast.success('Instância desconectada!');
      fetchInstances();
    } catch (error) {
      console.error('Error disconnecting instance:', error);
      toast.error('Erro ao desconectar instância');
    }
  };

  const handleDelete = async (instanceName: string) => {
    try {
      const { data, error } = await supabase.functions.invoke('evolution-api', {
        body: { 
          action: 'delete',
          instanceName
        }
      });

      if (error) throw error;

      console.log('Delete response:', data);
      toast.success('Instância deletada!');
      fetchInstances();
    } catch (error) {
      console.error('Error deleting instance:', error);
      toast.error('Erro ao deletar instância');
    }
  };

  const handleShowQR = async (instanceName: string) => {
    await handleConnect(instanceName);
  };

  const handleLogout = async () => {
    await supabase.auth.signOut();
    navigate("/auth");
  };

  if (!user) {
    return null;
  }

  return (
    <div className="min-h-screen bg-background">
      <div className="container mx-auto px-4 py-8">
        <div className="mb-8 flex items-center justify-between">
          <div>
            <h1 className="text-2xl md:text-4xl font-bold text-foreground mb-2 whitespace-nowrap">
              Minha instância Zylo
            </h1>
            <p className="text-muted-foreground">
              Gerencie suas instâncias WhatsApp
            </p>
          </div>
          <div className="flex items-center gap-4">
            {userRole && (
              <Badge variant={userRole === 'admin' ? 'default' : 'secondary'}>
                {userRole === 'admin' ? 'Administrador' : 'Cliente'}
              </Badge>
            )}
            <Button variant="outline" onClick={handleLogout}>
              <LogOut className="w-4 h-4 mr-2" />
              Sair
            </Button>
          </div>
        </div>

        <div className="flex items-center justify-between mb-6">
          <div></div>
          <div className="flex gap-2">
            <CreateInstanceDialog
              onCreateInstance={handleCreateInstance}
              isAdminMode={false}
            />
            <Button
              variant="outline"
              onClick={fetchInstances}
              disabled={isLoading}
            >
              {isLoading ? (
                <Loader2 className="w-4 h-4 mr-2 animate-spin" />
              ) : (
                <RefreshCw className="w-4 h-4 mr-2" />
              )}
              Atualizar
            </Button>
          </div>
        </div>

        {isLoading ? (
          <div className="flex items-center justify-center py-12">
            <Loader2 className="w-8 h-8 animate-spin text-muted-foreground" />
          </div>
        ) : instances.length === 0 ? (
          <div className="text-center py-12 bg-card rounded-lg border">
            <p className="text-muted-foreground mb-4">
              Nenhuma instância encontrada
            </p>
            <p className="text-sm text-muted-foreground">
              Clique em "Nova Instância" para criar sua primeira instância
            </p>
          </div>
        ) : (
          <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-3">
            {instances.map((instance) => (
              <InstanceCard
                key={instance.id}
                instance={instance}
                onConnect={handleConnect}
                onDisconnect={handleDisconnect}
                onDelete={handleDelete}
                onShowQR={handleShowQR}
                showDelete={false}
              />
            ))}
          </div>
        )}

        <QRCodeDialog
          open={qrCodeDialog.open}
          onOpenChange={(open) => setQrCodeDialog({ ...qrCodeDialog, open })}
          qrCode={qrCodeDialog.qrCode}
          instanceName={qrCodeDialog.instanceName}
        />
      </div>
    </div>
  );
};

export default Index;
