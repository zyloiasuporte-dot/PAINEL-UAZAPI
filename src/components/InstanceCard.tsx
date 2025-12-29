import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { Wifi, WifiOff, RefreshCw, Loader2 } from "lucide-react";
import { useState } from "react";

interface Instance {
  id: string;
  name: string;
  connectionStatus: string;
  number?: string;
  profileName?: string;
  profilePicUrl?: string;
}

interface InstanceCardProps {
  instance: Instance;
  onConnect: (name: string) => void;
  onDisconnect: (name: string) => void;
  onDelete: (name: string) => void;
  onShowQR: (name: string) => void;
  showDelete?: boolean;
}

export const InstanceCard = ({ 
  instance, 
  onConnect, 
  onDisconnect, 
  onDelete, 
  onShowQR,
  showDelete = true
}: InstanceCardProps) => {
  const [isLoading, setIsLoading] = useState(false);
  const [showDisconnectDialog, setShowDisconnectDialog] = useState(false);
  const [showDeleteDialog, setShowDeleteDialog] = useState(false);
  const instanceName = instance.name;
  const status = instance.connectionStatus;
  const isConnected = status === 'open';
  const isConnecting = status === 'connecting';

  const handleConnect = async () => {
    setIsLoading(true);
    await onConnect(instanceName);
    setIsLoading(false);
  };

  const handleDisconnect = async () => {
    setIsLoading(true);
    setShowDisconnectDialog(false);
    await onDisconnect(instanceName);
    setIsLoading(false);
  };

  const handleDelete = async () => {
    setIsLoading(true);
    setShowDeleteDialog(false);
    await onDelete(instanceName);
    setIsLoading(false);
  };

  const handleRefreshStatus = async () => {
    setIsLoading(true);
    await onConnect(instanceName);
    setIsLoading(false);
  };


  return (
    <Card className="hover:shadow-lg transition-shadow">
      <CardHeader>
        <div className="flex items-start justify-between">
          <div className="flex-1">
            <CardTitle className="text-lg">{instanceName}</CardTitle>
            <CardDescription className="mt-1">
              Instância WhatsApp
            </CardDescription>
          </div>
          <Badge 
            variant={isConnected ? "default" : isConnecting ? "outline" : "secondary"}
            className={
              isConnected 
                ? "bg-success text-success-foreground" 
                : isConnecting 
                  ? "border-amber-500 text-amber-600 bg-amber-50" 
                  : ""
            }
          >
            {isConnected ? (
              <><Wifi className="w-3 h-3 mr-1" /> Conectado</>
            ) : isConnecting ? (
              <><RefreshCw className="w-3 h-3 mr-1 animate-spin" /> Conectando</>
            ) : (
              <><WifiOff className="w-3 h-3 mr-1" /> Desconectado</>
            )}
          </Badge>
        </div>
      </CardHeader>
      <CardContent>
        <div className="flex flex-wrap gap-2">
          {isConnected ? (
            <Button
              onClick={() => setShowDisconnectDialog(true)}
              disabled={isLoading}
              size="sm"
              variant="destructive"
            >
              {isLoading ? (
                <Loader2 className="w-4 h-4 mr-2 animate-spin" />
              ) : (
                <WifiOff className="w-4 h-4 mr-2" />
              )}
              Desconectar
            </Button>
          ) : (
            <Button
              onClick={handleConnect}
              disabled={isLoading}
              size="sm"
              variant="default"
              className="bg-success hover:bg-success/90"
            >
              {isLoading ? (
                <Loader2 className="w-4 h-4 mr-2 animate-spin" />
              ) : (
                <Wifi className="w-4 h-4 mr-2" />
              )}
              {isConnecting ? 'Ver QR Code' : 'Conectar'}
            </Button>
          )}
          <Button
            onClick={handleRefreshStatus}
            disabled={isLoading}
            size="sm"
            variant="outline"
          >
            {isLoading ? (
              <Loader2 className="w-4 h-4 mr-2 animate-spin" />
            ) : (
              <RefreshCw className="w-4 h-4 mr-2" />
            )}
            Atualizar Status
          </Button>
          {showDelete && (
            <Button
              onClick={() => setShowDeleteDialog(true)}
              disabled={isLoading}
              size="sm"
              variant="outline"
              className="text-destructive hover:text-destructive"
            >
              Excluir
            </Button>
          )}
        </div>
      </CardContent>
      
      <AlertDialog open={showDisconnectDialog} onOpenChange={setShowDisconnectDialog}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Confirmar desconexão</AlertDialogTitle>
            <AlertDialogDescription>
              Tem certeza que deseja desconectar a instância "{instanceName}"? Você precisará escanear o QR Code novamente para reconectar.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancelar</AlertDialogCancel>
            <AlertDialogAction onClick={handleDisconnect} className="bg-destructive text-destructive-foreground hover:bg-destructive/90">
              Desconectar
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      {showDelete && (
        <AlertDialog open={showDeleteDialog} onOpenChange={setShowDeleteDialog}>
          <AlertDialogContent>
            <AlertDialogHeader>
              <AlertDialogTitle>Confirmar exclusão</AlertDialogTitle>
              <AlertDialogDescription>
                Tem certeza que deseja excluir a instância "{instanceName}"? Esta ação não pode ser desfeita e você perderá todos os dados associados a esta instância.
              </AlertDialogDescription>
            </AlertDialogHeader>
            <AlertDialogFooter>
              <AlertDialogCancel>Cancelar</AlertDialogCancel>
              <AlertDialogAction onClick={handleDelete} className="bg-destructive text-destructive-foreground hover:bg-destructive/90">
                Excluir
              </AlertDialogAction>
            </AlertDialogFooter>
          </AlertDialogContent>
        </AlertDialog>
      )}
    </Card>
  );
};
