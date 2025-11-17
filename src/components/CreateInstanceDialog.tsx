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
  isAdminMode?: boolean;
}

export const CreateInstanceDialog = ({
  onCreateInstance,
  open: controlledOpen,
  onOpenChange,
  onInstanceCreated,
  userId,
  isAdminMode = false,
}: CreateInstanceDialogProps) => {
  const [internalOpen, setInternalOpen] = useState(false);
  const [instanceName, setInstanceName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [fullName, setFullName] = useState("");
  const [instanceNumber, setInstanceNumber] = useState("");
  const [token, setToken] = useState("");
  const [isLoading, setIsLoading] = useState(false);
  const { toast } = useToast();

  const open = controlledOpen !== undefined ? controlledOpen : internalOpen;
  const setOpen = onOpenChange || setInternalOpen;

  const handleCreate = async () => {
    if (!instanceName.trim()) return;
    
    if (isAdminMode) {
      if (!email.trim() || !password.trim() || !fullName.trim() || !instanceNumber.trim() || !token.trim()) {
        toast({
          title: "Erro",
          description: "Preencha todos os campos obrigatórios",
          variant: "destructive",
        });
        return;
      }

      // Validar email
      const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
      if (!emailRegex.test(email)) {
        toast({
          title: "Erro",
          description: "Digite um email válido",
          variant: "destructive",
        });
        return;
      }

      // Validar senha
      if (password.length < 6) {
        toast({
          title: "Erro",
          description: "A senha deve ter no mínimo 6 caracteres",
          variant: "destructive",
        });
        return;
      }
    }

    setIsLoading(true);
    try {
      if (onCreateInstance) {
        // Old API for backward compatibility
        await onCreateInstance(instanceName.trim());
      } else {
        let targetUserId = userId;

        // If admin mode, create user first
        if (isAdminMode) {
          const { data: authData, error: authError } = await supabase.auth.signUp({
            email: email.trim(),
            password: password,
            options: {
              emailRedirectTo: `${window.location.origin}/`,
              data: {
                full_name: fullName.trim()
              }
            }
          });

          if (authError) {
            if (authError.message.includes("already registered")) {
              throw new Error("Este email já está cadastrado");
            }
            throw authError;
          }

          if (!authData.user) {
            throw new Error("Erro ao criar usuário");
          }

          targetUserId = authData.user.id;
        } else {
          // Regular mode - get current session
          const { data: { session } } = await supabase.auth.getSession();
          if (!session) {
            toast({
              title: "Erro",
              description: "Você precisa estar logado para criar uma instância",
              variant: "destructive",
            });
            return;
          }
          targetUserId = targetUserId || session.user.id;
        }

        const response = await supabase.functions.invoke("evolution-api", {
          body: {
            action: "create",
            instanceName: instanceName.trim(),
            qrcode: true,
            userId: targetUserId,
            instanceNumber: isAdminMode ? instanceNumber.trim() : undefined,
            token: isAdminMode ? token.trim() : undefined,
          },
        });

        if (response.error) throw response.error;

        toast({
          title: "Sucesso",
          description: isAdminMode 
            ? "Usuário e instância criados com sucesso" 
            : "Instância criada com sucesso",
        });

        if (onInstanceCreated) {
          onInstanceCreated();
        }
      }

      setInstanceName("");
      setEmail("");
      setPassword("");
      setFullName("");
      setInstanceNumber("");
      setToken("");
      setOpen(false);
    } catch (error: any) {
      console.error("Error creating instance:", error);
      toast({
        title: "Erro",
        description: error.message || "Não foi possível criar a instância",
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
          <DialogTitle>
            {isAdminMode ? "Adicionar Novo Usuário e Instância" : "Criar Nova Instância"}
          </DialogTitle>
          <DialogDescription>
            {isAdminMode 
              ? "Preencha todos os campos para criar um novo usuário e sua instância WhatsApp"
              : "Digite o nome para sua nova instância WhatsApp"
            }
          </DialogDescription>
        </DialogHeader>
        <div className="space-y-4 py-4">
          {isAdminMode && (
            <>
              <div className="space-y-2">
                <Label htmlFor="fullName">Nome do Usuário (Barbearia)</Label>
                <Input
                  id="fullName"
                  type="text"
                  placeholder="Nome da Barbearia"
                  value={fullName}
                  onChange={(e) => setFullName(e.target.value)}
                />
              </div>
              <div className="space-y-2">
                <Label htmlFor="email">E-mail</Label>
                <Input
                  id="email"
                  type="email"
                  placeholder="usuario@email.com"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                />
              </div>
              <div className="space-y-2">
                <Label htmlFor="password">Senha</Label>
                <Input
                  id="password"
                  type="password"
                  placeholder="Mínimo 6 caracteres"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                />
              </div>
              <div className="space-y-2">
                <Label htmlFor="instanceName">Nome da Instância</Label>
                <Input
                  id="instanceName"
                  placeholder="minha-instancia"
                  value={instanceName}
                  onChange={(e) => setInstanceName(e.target.value)}
                />
              </div>
              <div className="space-y-2">
                <Label htmlFor="instanceNumber">Número da Instância</Label>
                <Input
                  id="instanceNumber"
                  type="text"
                  placeholder="5511999999999"
                  value={instanceNumber}
                  onChange={(e) => setInstanceNumber(e.target.value)}
                />
              </div>
              <div className="space-y-2">
                <Label htmlFor="token">Token da Instância</Label>
                <Input
                  id="token"
                  type="text"
                  placeholder="Token de autenticação"
                  value={token}
                  onChange={(e) => setToken(e.target.value)}
                />
              </div>
            </>
          )}
          {!isAdminMode && (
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
          )}
          <Button
            onClick={handleCreate}
            disabled={
              !instanceName.trim() || 
              isLoading || 
              (isAdminMode && (!email.trim() || !password.trim() || !fullName.trim() || !instanceNumber.trim() || !token.trim()))
            }
            className="w-full"
          >
            {isLoading ? (
              <>
                <Loader2 className="w-4 h-4 mr-2 animate-spin" />
                {isAdminMode ? "Criando usuário e instância..." : "Criando..."}
              </>
            ) : (
              <>
                <Plus className="w-4 h-4 mr-2" />
                {isAdminMode ? "Criar Usuário e Instância" : "Criar Instância"}
              </>
            )}
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  );
};
