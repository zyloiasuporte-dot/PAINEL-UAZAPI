import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Wifi, WifiOff, QrCode, Trash2, Loader2 } from "lucide-react";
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
}

export const InstanceCard = ({ instance, onConnect, onDisconnect, onDelete, onShowQR }: InstanceCardProps) => {
  const [isLoading, setIsLoading] = useState(false);
  const instanceName = instance.name;
  const status = instance.connectionStatus;
  const isConnected = status === 'open';

  const handleConnect = async () => {
    setIsLoading(true);
    await onConnect(instanceName);
    setIsLoading(false);
  };

  const handleDisconnect = async () => {
    setIsLoading(true);
    await onDisconnect(instanceName);
    setIsLoading(false);
  };

  const handleDelete = async () => {
    setIsLoading(true);
    await onDelete(instanceName);
    setIsLoading(false);
  };

  const handleShowQR = async () => {
    setIsLoading(true);
    await onShowQR(instanceName);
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
            variant={isConnected ? "default" : "secondary"}
            className={isConnected ? "bg-success text-success-foreground" : ""}
          >
            {isConnected ? (
              <><Wifi className="w-3 h-3 mr-1" /> Conectado</>
            ) : (
              <><WifiOff className="w-3 h-3 mr-1" /> Desconectado</>
            )}
          </Badge>
        </div>
      </CardHeader>
      <CardContent>
        <div className="flex flex-wrap gap-2">
          {!isConnected ? (
            <>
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
                Conectar
              </Button>
              <Button
                onClick={handleShowQR}
                disabled={isLoading}
                size="sm"
                variant="outline"
              >
                {isLoading ? (
                  <Loader2 className="w-4 h-4 mr-2 animate-spin" />
                ) : (
                  <QrCode className="w-4 h-4 mr-2" />
                )}
                Ver QR Code
              </Button>
            </>
          ) : (
            <Button
              onClick={handleDisconnect}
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
          )}
          <Button
            onClick={handleDelete}
            disabled={isLoading}
            size="sm"
            variant="outline"
            className="text-destructive hover:bg-destructive hover:text-destructive-foreground"
          >
            {isLoading ? (
              <Loader2 className="w-4 h-4 mr-2 animate-spin" />
            ) : (
              <Trash2 className="w-4 h-4 mr-2" />
            )}
            Deletar
          </Button>
        </div>
      </CardContent>
    </Card>
  );
};
