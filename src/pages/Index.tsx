import { useState, useEffect } from "react";
import { useNavigate } from "react-router-dom";
import { useAuth } from "@/contexts/AuthContext";
import { supabase } from "@/integrations/supabase/client";
import { toast } from "sonner";
import { InstanceCard } from "@/components/InstanceCard";
import { AddInstanceDialog } from "@/components/AddInstanceDialog";
import { QRCodeDialog } from "@/components/QRCodeDialog";
import { LabelsManager } from "@/components/LabelsManager";
import { Loader2, RefreshCw, LogOut, Tag } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
interface Instance {
  id: string;
  instance_name: string;
  instance_url: string;
  token: string;
  connectionStatus: string;
}

const Index = () => {
  const navigate = useNavigate();
  const { user, session, role, loading: authLoading, roleLoading } = useAuth();
  const [instances, setInstances] = useState<Instance[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [isLoggingOut, setIsLoggingOut] = useState(false);
  const [qrCodeDialog, setQrCodeDialog] = useState({ open: false, qrCode: null as string | null, instanceName: "" });

  // Redirect to auth if not logged in, redirect admins to admin panel
  useEffect(() => {
    let mounted = true;
    
    if (authLoading || roleLoading) return;
    
    if (!session && mounted) {
      navigate("/auth", { replace: true });
      return;
    }
    
    // Aguardar role carregar antes de decidir redirecionamento
    if (session && !role) return;
    
    // Redirect admins to admin panel
    if (role === 'admin' && mounted) {
      navigate("/admin", { replace: true });
      return;
    }
    
    // If user is client, fetch instances
    if (user && mounted) {
      fetchInstances();
    }

    return () => {
      mounted = false;
    };
  }, [session, user, role, authLoading, navigate]);

  // Realtime subscription for instances updates
  useEffect(() => {
    if (!user) return;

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
  }, [user]);

  const fetchInstances = async () => {
    if (!user) return;
    
    setIsLoading(true);
    try {
      const { data, error } = await supabase.functions.invoke('uazapi', {
        body: { 
          action: 'list',
          userId: user.id
        }
      });

      if (error) throw error;

      // Map the response to expected format
      const mappedInstances = (data || []).map((inst: any) => ({
        id: inst.id,
        instance_name: inst.instance_name,
        instance_url: inst.instance_url,
        token: inst.token,
        connectionStatus: inst.connectionStatus || 'close',
        name: inst.instance_name, // For InstanceCard compatibility
      }));

      setInstances(mappedInstances);
    } catch (error) {
      console.error('Error fetching instances:', error);
      toast.error('Erro ao carregar instâncias');
    } finally {
      setIsLoading(false);
    }
  };

  const handleConnect = async (instanceName: string) => {
    const instance = instances.find(i => i.instance_name === instanceName);
    if (!instance) return;

    try {
      const { data, error } = await supabase.functions.invoke('uazapi', {
        body: { 
          action: 'connect',
          instanceId: instance.id
        }
      });

      if (error) throw error;

      console.log('Connect response:', data);

      // UAZAPI retorna qrcode em diferentes formatos - verificar estrutura aninhada
      const qrCode = data?.instance?.qrcode || data?.qrcode || data?.base64 || data?.qr;
      
      if (qrCode) {
        setQrCodeDialog({
          open: true,
          qrCode: qrCode,
          instanceName
        });
        toast.success('QR Code gerado!');
      } else if (data?.status?.connected || data?.instance?.status === 'connected' || data?.connected) {
        toast.info('Instância já está conectada!');
      } else {
        toast.warning('QR Code não disponível. Tente novamente.');
      }
    } catch (error) {
      console.error('Error connecting instance:', error);
      toast.error('Erro ao conectar instância');
    }
  };

  const handleDisconnect = async (instanceName: string) => {
    const instance = instances.find(i => i.instance_name === instanceName);
    if (!instance) return;

    try {
      const { data, error } = await supabase.functions.invoke('uazapi', {
        body: { 
          action: 'disconnect',
          instanceId: instance.id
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
    const instance = instances.find(i => i.instance_name === instanceName);
    if (!instance) return;

    try {
      const { data, error } = await supabase.functions.invoke('uazapi', {
        body: { 
          action: 'delete',
          instanceId: instance.id
        }
      });

      if (error) throw error;

      console.log('Delete response:', data);
      toast.success('Instância removida!');
      fetchInstances();
    } catch (error) {
      console.error('Error deleting instance:', error);
      toast.error('Erro ao remover instância');
    }
  };

  const handleShowQR = async (instanceName: string) => {
    await handleConnect(instanceName);
  };

  const handleLogout = async () => {
    if (isLoggingOut) return;
    
    setIsLoggingOut(true);
    try {
      await supabase.auth.signOut();
    } catch (error) {
      console.error('Error signing out:', error);
    } finally {
      setIsLoggingOut(false);
    }
  };

  if (authLoading || roleLoading) {
    return (
      <div className="min-h-screen flex items-center justify-center">
        <Loader2 className="h-8 w-8 animate-spin text-primary" />
      </div>
    );
  }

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
            <Button 
              variant="outline" 
              onClick={handleLogout}
              disabled={isLoggingOut}
            >
              {isLoggingOut ? (
                <>
                  <Loader2 className="w-4 h-4 mr-2 animate-spin" />
                  Saindo...
                </>
              ) : (
                <>
                  <LogOut className="w-4 h-4 mr-2" />
                  Sair
                </>
              )}
            </Button>
          </div>
        </div>

        <div className="flex items-center justify-between mb-6">
          <div></div>
          <div className="flex gap-2">
            <AddInstanceDialog
              onInstanceAdded={fetchInstances}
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
              Clique em "Adicionar Instância" para vincular uma instância da UAZAPI
            </p>
          </div>
        ) : (
          <Tabs defaultValue="instances" className="w-full">
            <TabsList className="mb-4">
              <TabsTrigger value="instances">Instâncias</TabsTrigger>
              <TabsTrigger value="labels" className="flex items-center gap-2">
                <Tag className="h-4 w-4" />
                Etiquetas
              </TabsTrigger>
            </TabsList>
            
            <TabsContent value="instances">
              <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-3">
                {instances.map((instance) => (
                  <InstanceCard
                    key={instance.id}
                    instance={{
                      id: instance.id,
                      name: instance.instance_name,
                      connectionStatus: instance.connectionStatus,
                    }}
                    onConnect={handleConnect}
                    onDisconnect={handleDisconnect}
                    onDelete={handleDelete}
                    onShowQR={handleShowQR}
                    showDelete={false}
                  />
                ))}
              </div>
            </TabsContent>
            
            <TabsContent value="labels">
              <div className="space-y-4">
                {instances.map((instance) => (
                  <LabelsManager
                    key={instance.id}
                    instanceId={instance.id}
                    instanceName={instance.instance_name}
                  />
                ))}
              </div>
            </TabsContent>
          </Tabs>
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
