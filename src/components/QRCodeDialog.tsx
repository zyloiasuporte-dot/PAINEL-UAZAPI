import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Loader2 } from "lucide-react";

interface QRCodeDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  qrCode: string | null;
  instanceName: string;
}

export const QRCodeDialog = ({ open, onOpenChange, qrCode, instanceName }: QRCodeDialogProps) => {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>QR Code - {instanceName}</DialogTitle>
          <DialogDescription>
            Escaneie este QR Code com o WhatsApp do seu celular
          </DialogDescription>
        </DialogHeader>
        <div className="flex items-center justify-center p-6 bg-muted rounded-lg">
          {qrCode ? (
            <img 
              src={qrCode} 
              alt="QR Code"
              className="w-64 h-64 object-contain"
            />
          ) : (
            <div className="flex flex-col items-center gap-4">
              <Loader2 className="w-12 h-12 animate-spin text-muted-foreground" />
              <p className="text-sm text-muted-foreground">Carregando QR Code...</p>
            </div>
          )}
        </div>
      </DialogContent>
    </Dialog>
  );
};
