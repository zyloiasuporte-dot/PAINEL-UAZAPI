import { useState } from "react";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Plus, Loader2 } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { useToast } from "@/hooks/use-toast";

interface CreateInstanceDialogProps {
  onCreateInstance?: (name: string) => Promise<void>;
  open?: boolean;
  onOpenChange?: (open: boolean) => void;
  onInstanceCreated?: () => void;
  userId?: string;
}

export const CreateInstanceDialog = ({
  onCreateInstance,
  open: controlledOpen,
  onOpenChange,
  onInstanceCreated,
  userId,
}: CreateInstanceDialogProps) => {
  const [internalOpen, setInternalOpen] = useState(false);
  const [instanceName, setInstanceName] = useState("");
  const [isLoading, setIsLoading] = useState(false);
  const { toast } = useToast();

  const open = controlledOpen !== undefined ? controlledOpen : internalOpen;
  const setOpen = onOpenChange || setInternalOpen;

  const handleCreate = async () => {
    if (!instanceName.trim()) return;

    setIsLoading(true);
    try {
      if (onCreateInstance) {
        // Old API for backward compatibility
        await onCreateInstance(instanceName.trim());
      } else {
        // New API for admin panel
        const { data: { session } } = await supabase.auth.getSession();
        if (!session) {
          toast({
            title: "Erro",
            description: "Você precisa estar logado para criar uma instância",
            variant: "destructive",
          });
          return;
        }

        const targetUserId = userId || session.user.id;

        const response = await supabase.functions.invoke("evolution-api", {
          body: {
            action: "create",
            instanceName: instanceName.trim(),
            qrcode: true,
            userId: targetUserId,
          },
        });

        if (response.error) throw response.error;

        toast({
          title: "Sucesso",
          description: "Instância criada com sucesso",
        });

        if (onInstanceCreated) {
          onInstanceCreated();
        }
      }

      setInstanceName("");
      setOpen(false);
    } catch (error) {
      console.error("Error creating instance:", error);
      toast({
        title: "Erro",
        description: "Não foi possível criar a instância",
        variant: "destructive",
      });
    } finally {
      setIsLoading(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      {!controlledOpen && (
        <DialogTrigger asChild>
          <Button className="bg-primary hover:bg-primary/90">
            <Plus className="w-4 h-4 mr-2" />
            Nova Instância
          </Button>
        </DialogTrigger>
      )}
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Criar Nova Instância</DialogTitle>
          <DialogDescription>
            Digite o nome para sua nova instância WhatsApp
          </DialogDescription>
        </DialogHeader>
        <div className="space-y-4 py-4">
          <div className="space-y-2">
            <Label htmlFor="instanceName">Nome da Instância</Label>
            <Input
              id="instanceName"
              placeholder="minha-instancia"
              value={instanceName}
              onChange={(e) => setInstanceName(e.target.value)}
              onKeyDown={(e) => e.key === "Enter" && handleCreate()}
            />
          </div>
          <Button
            onClick={handleCreate}
            disabled={!instanceName.trim() || isLoading}
            className="w-full"
          >
            {isLoading ? (
              <>
                <Loader2 className="w-4 h-4 mr-2 animate-spin" />
                Criando...
              </>
            ) : (
              <>
                <Plus className="w-4 h-4 mr-2" />
                Criar Instância
              </>
            )}
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  );
};
