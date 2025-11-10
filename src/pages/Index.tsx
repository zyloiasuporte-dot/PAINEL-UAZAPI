import { useState, useEffect } from "react";
import { supabase } from "@/integrations/supabase/client";
import { toast } from "sonner";
import { InstanceCard } from "@/components/InstanceCard";
import { CreateInstanceDialog } from "@/components/CreateInstanceDialog";
import { QRCodeDialog } from "@/components/QRCodeDialog";
import { Loader2, RefreshCw } from "lucide-react";
import { Button } from "@/components/ui/button";

interface Instance {
  id: string;
  name: string;
  connectionStatus: string;
  number?: string;
  profileName?: string;
  profilePicUrl?: string;
}

const Index = () => {
  const [instances, setInstances] = useState<Instance[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [qrCodeDialog, setQrCodeDialog] = useState({ open: false, qrCode: null as string | null, instanceName: "" });

  const fetchInstances = async () => {
    setIsLoading(true);
    try {
      const { data, error } = await supabase.functions.invoke('evolution-api', {
        body: { action: 'list' }
      });

      if (error) throw error;

      console.log('Instances fetched:', data);
      setInstances(data || []);
    } catch (error) {
      console.error('Error fetching instances:', error);
      toast.error('Erro ao carregar instâncias');
    } finally {
      setIsLoading(false);
    }
  };

  useEffect(() => {
    fetchInstances();
  }, []);

  const handleCreateInstance = async (name: string) => {
    try {
      const { data, error } = await supabase.functions.invoke('evolution-api', {
        body: { 
          action: 'create',
          instanceName: name,
          qrcode: true
        }
      });

      if (error) throw error;

      console.log('Instance created:', data);
      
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

  return (
    <div className="min-h-screen bg-background">
      <div className="container mx-auto px-4 py-8">
        <div className="mb-8">
          <h1 className="text-4xl font-bold text-foreground mb-2">
            Painel Evolution API
          </h1>
          <p className="text-muted-foreground">
            Gerencie suas instâncias WhatsApp
          </p>
        </div>

        <div className="flex items-center justify-between mb-6">
          <CreateInstanceDialog onCreateInstance={handleCreateInstance} />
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
