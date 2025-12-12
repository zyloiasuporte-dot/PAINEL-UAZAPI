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

interface AddInstanceDialogProps {
  open?: boolean;
  onOpenChange?: (open: boolean) => void;
  onInstanceAdded?: () => void;
  userId?: string;
  isAdminMode?: boolean;
}

export const AddInstanceDialog = ({
  open: controlledOpen,
  onOpenChange,
  onInstanceAdded,
  userId,
  isAdminMode = false,
}: AddInstanceDialogProps) => {
  const [internalOpen, setInternalOpen] = useState(false);
  const [instanceName, setInstanceName] = useState("");
  const [instanceUrl, setInstanceUrl] = useState("");
  const [instanceToken, setInstanceToken] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [isLoading, setIsLoading] = useState(false);
  const { toast } = useToast();

  const open = controlledOpen !== undefined ? controlledOpen : internalOpen;
  const setOpen = onOpenChange || setInternalOpen;
  const isControlled = controlledOpen !== undefined;

  const handleAdd = async () => {
    if (!instanceName.trim() || !instanceUrl.trim() || !instanceToken.trim()) {
      toast({
        title: "Campos obrigatórios",
        description: "Preencha todos os campos da instância",
        variant: "destructive",
      });
      return;
    }

    // Validate URL format
    try {
      new URL(instanceUrl.trim());
    } catch {
      toast({
        title: "URL inválida",
        description: "A URL da instância deve ser válida (ex: https://sua-instancia.uazapi.com)",
        variant: "destructive",
      });
      return;
    }

    if (isAdminMode) {
      if (!email.trim() || !password.trim()) {
        toast({
          title: "Campos obrigatórios",
          description: "Email e senha são obrigatórios",
          variant: "destructive",
        });
        return;
      }

      const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
      if (!emailRegex.test(email)) {
        toast({
          title: "Email inválido",
          description: "Por favor, insira um email válido",
          variant: "destructive",
        });
        return;
      }

      if (password.length < 6) {
        toast({
          title: "Senha inválida",
          description: "Senha deve ter no mínimo 6 caracteres",
          variant: "destructive",
        });
        return;
      }
    }

    setIsLoading(true);
    try {
      let targetUserId = userId;

      // If admin mode, create user first
      if (isAdminMode) {
        const { data: createUserData, error: createUserError } = await supabase.functions.invoke("create-user", {
          body: {
            email: email.trim(),
            password: password,
          }
        });

        if (createUserError) {
          toast({
            title: "Erro ao criar usuário",
            description: createUserError.message || "Não foi possível criar o usuário",
            variant: "destructive",
          });
          throw createUserError;
        }

        if (createUserData?.error) {
          toast({
            title: "Erro ao criar usuário",
            description: createUserData.error,
            variant: "destructive",
          });
          throw new Error(createUserData.error);
        }

        if (!createUserData?.userId) {
          toast({
            title: "Erro ao criar usuário",
            description: "Nenhum ID de usuário foi retornado",
            variant: "destructive",
          });
          throw new Error("Erro ao criar usuário");
        }

        targetUserId = createUserData.userId;
      } else {
        // Regular mode - get current session
        const { data: { session } } = await supabase.auth.getSession();
        if (!session) {
          toast({
            title: "Erro",
            description: "Você precisa estar logado",
            variant: "destructive",
          });
          return;
        }
        targetUserId = targetUserId || session.user.id;
      }

      // Add instance via UAZAPI edge function
      const { data, error } = await supabase.functions.invoke("uazapi", {
        body: {
          action: "add",
          instanceName: instanceName.trim(),
          instanceUrl: instanceUrl.trim().replace(/\/$/, ''), // Remove trailing slash
          instanceToken: instanceToken.trim(),
          userId: targetUserId,
        },
      });

      if (error) {
        toast({
          title: "Erro ao adicionar instância",
          description: error.message || "Não foi possível adicionar a instância",
          variant: "destructive",
        });
        throw error;
      }

      if (data?.error) {
        toast({
          title: "Erro ao adicionar instância",
          description: data.error,
          variant: "destructive",
        });
        throw new Error(data.error);
      }

      toast({
        title: "Sucesso!",
        description: isAdminMode
          ? "Usuário e instância adicionados com sucesso"
          : "Instância adicionada com sucesso",
      });

      // Reset form
      setInstanceName("");
      setInstanceUrl("");
      setInstanceToken("");
      setEmail("");
      setPassword("");
      setOpen(false);

      if (onInstanceAdded) {
        onInstanceAdded();
      }
    } catch (error: unknown) {
      console.error("Error adding instance:", error);
    } finally {
      setIsLoading(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      {!isControlled && (
        <DialogTrigger asChild>
          <Button className="bg-primary hover:bg-primary/90">
            <Plus className="w-4 h-4 mr-2" />
            Adicionar Instância
          </Button>
        </DialogTrigger>
      )}
      <DialogContent className="w-[95vw] max-w-md mx-auto sm:w-full">
        <DialogHeader>
          <DialogTitle>
            {isAdminMode ? "Adicionar Novo Usuário e Instância" : "Adicionar Instância Existente"}
          </DialogTitle>
          <DialogDescription>
            {isAdminMode
              ? "Preencha todos os campos para criar um novo usuário e vincular uma instância UAZAPI"
              : "Adicione uma instância já criada no painel da UAZAPI"
            }
          </DialogDescription>
        </DialogHeader>
        <div className="space-y-4 py-4">
          {isAdminMode && (
            <>
              <div className="space-y-2">
                <Label htmlFor="email">E-mail do usuário</Label>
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
            </>
          )}
          
          <div className="space-y-2">
            <Label htmlFor="instanceName">Nome da Instância</Label>
            <Input
              id="instanceName"
              placeholder="Ex: WhatsApp Principal"
              value={instanceName}
              onChange={(e) => setInstanceName(e.target.value)}
              maxLength={50}
            />
            <p className="text-xs text-muted-foreground">
              Um nome para identificar esta instância
            </p>
          </div>
          
          <div className="space-y-2">
            <Label htmlFor="instanceUrl">URL da Instância</Label>
            <Input
              id="instanceUrl"
              placeholder="https://sua-instancia.uazapi.com"
              value={instanceUrl}
              onChange={(e) => setInstanceUrl(e.target.value)}
            />
            <p className="text-xs text-muted-foreground">
              URL fornecida pela UAZAPI
            </p>
          </div>
          
          <div className="space-y-2">
            <Label htmlFor="instanceToken">Token da Instância</Label>
            <Input
              id="instanceToken"
              type="password"
              placeholder="Token da UAZAPI"
              value={instanceToken}
              onChange={(e) => setInstanceToken(e.target.value)}
            />
            <p className="text-xs text-muted-foreground">
              Token de autenticação da sua instância
            </p>
          </div>

          <Button
            onClick={handleAdd}
            disabled={
              !instanceName.trim() ||
              !instanceUrl.trim() ||
              !instanceToken.trim() ||
              isLoading ||
              (isAdminMode && (!email.trim() || !password.trim()))
            }
            className="w-full"
          >
            {isLoading ? (
              <>
                <Loader2 className="w-4 h-4 mr-2 animate-spin" />
                {isAdminMode ? "Adicionando..." : "Verificando..."}
              </>
            ) : (
              <>
                <Plus className="w-4 h-4 mr-2" />
                {isAdminMode ? "Criar Usuário e Adicionar Instância" : "Adicionar Instância"}
              </>
            )}
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  );
};
