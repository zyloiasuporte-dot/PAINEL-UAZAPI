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
  const isControlled = controlledOpen !== undefined;

  const handleCreate = async () => {
    if (!instanceName.trim()) return;
    
    if (isAdminMode) {
      // Validate full name
      if (!fullName.trim()) {
        toast({
          title: "Campo obrigatório",
          description: "Nome do usuário é obrigatório",
          variant: "destructive",
        });
        return;
      }

      if (fullName.trim().length > 100) {
        toast({
          title: "Nome muito longo",
          description: "Nome do usuário deve ter no máximo 100 caracteres",
          variant: "destructive",
        });
        return;
      }

      // Validate email
      if (!email.trim()) {
        toast({
          title: "Campo obrigatório",
          description: "Email é obrigatório",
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

      // Validate password
      if (!password.trim() || password.length < 6) {
        toast({
          title: "Senha inválida",
          description: "Senha deve ter no mínimo 6 caracteres",
          variant: "destructive",
        });
        return;
      }

      // Validate instance number
      if (!instanceNumber.trim()) {
        toast({
          title: "Campo obrigatório",
          description: "Número da instância é obrigatório",
          variant: "destructive",
        });
        return;
      }

      if (instanceNumber.trim().length > 20) {
        toast({
          title: "Número muito longo",
          description: "Número da instância deve ter no máximo 20 caracteres",
          variant: "destructive",
        });
        return;
      }

      // Validate token
      if (!token.trim()) {
        toast({
          title: "Campo obrigatório",
          description: "Token da instância é obrigatório",
          variant: "destructive",
        });
        return;
      }

      if (token.trim().length > 255) {
        toast({
          title: "Token muito longo",
          description: "Token da instância deve ter no máximo 255 caracteres",
          variant: "destructive",
        });
        return;
      }

      // Validate instance name length
      if (instanceName.trim().length > 50) {
        toast({
          title: "Nome muito longo",
          description: "Nome da instância deve ter no máximo 50 caracteres",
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
            if (authError.message.includes("already registered") || authError.message.includes("User already registered")) {
              toast({
                title: "Email já cadastrado",
                description: "Este email já está em uso. Use outro ou peça reset de senha.",
                variant: "destructive",
              });
              throw new Error("Este email já está cadastrado");
            }
            
            toast({
              title: "Erro ao criar usuário",
              description: authError.message || "Não foi possível criar o usuário",
              variant: "destructive",
            });
            throw authError;
          }

          if (!authData.user) {
            toast({
              title: "Erro ao criar usuário",
              description: "Nenhum usuário foi retornado pelo sistema",
              variant: "destructive",
            });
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

        const requestPayload = {
          action: "create",
          instanceName: instanceName.trim(),
          qrcode: true,
          userId: targetUserId,
          instanceNumber: isAdminMode ? instanceNumber.trim() : undefined,
          token: isAdminMode ? token.trim() : undefined,
        };

        console.log("=== FRONTEND: Calling evolution-api / or direct insert (admin) ===");
        console.log("Payload:", requestPayload);

        if (isAdminMode) {
          // Admin mode: we already have instance_number and token, just save instance in DB
          const { error: insertError } = await supabase
            .from("instances")
            .insert({
              user_id: targetUserId,
              instance_name: instanceName.trim(),
              instance_number: instanceNumber.trim(),
              token: token.trim(),
            });

          if (insertError) {
            console.error("Error inserting instance for admin:", insertError);
            toast({
              title: "Erro ao criar instância",
              description: insertError.message || "Não foi possível salvar a instância no banco.",
              variant: "destructive",
            });
            throw insertError;
          }
        } else {
          const response = await supabase.functions.invoke("evolution-api", {
            body: requestPayload,
          });

          console.log("=== FRONTEND: evolution-api response ===");
          console.log("Response data:", response.data);
          console.log("Response error:", response.error);

          if (response.error) {
            console.error("Evolution API error:", response.error);
            
            const errorMessage = response.error?.message || 
                                (typeof response.error === "string" ? response.error : "Verifique os dados da instância e tente novamente.");
            
            toast({
              title: "Erro ao criar instância",
              description: errorMessage,
              variant: "destructive",
            });
            throw response.error;
          }

          if (response.data?.error) {
            console.error("Evolution API returned error in data:", response.data.error);
            toast({
              title: "Erro ao criar instância",
              description: response.data.error,
              variant: "destructive",
            });
            throw new Error(response.data.error);
          }
        }

        toast({
          title: "Sucesso!",
          description: isAdminMode 
            ? "Usuário e instância criados com sucesso. O novo usuário já pode fazer login." 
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
      // Only show toast if we haven't already shown a specific error
      if (!error.message?.includes("já está cadastrado") && !error.message?.includes("criar usuário")) {
        toast({
          title: "Erro ao criar instância",
          description: error.message || "Não foi possível criar a instância. Tente novamente.",
          variant: "destructive",
        });
      }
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
            Nova Instância
          </Button>
        </DialogTrigger>
      )}
      <DialogContent className="w-[95vw] max-w-md mx-auto sm:w-full">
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
                  placeholder="Ex: Barbearia Estilo"
                  value={fullName}
                  onChange={(e) => setFullName(e.target.value)}
                  maxLength={100}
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
                  placeholder="Ex: WhatsApp Principal"
                  value={instanceName}
                  onChange={(e) => setInstanceName(e.target.value)}
                  maxLength={50}
                />
              </div>
              <div className="space-y-2">
                <Label htmlFor="instanceNumber">Número da Instância</Label>
                <Input
                  id="instanceNumber"
                  type="text"
                  placeholder="Ex: 5511999999999"
                  value={instanceNumber}
                  onChange={(e) => setInstanceNumber(e.target.value)}
                  maxLength={20}
                />
              </div>
              <div className="space-y-2">
                <Label htmlFor="token">Token da Instância</Label>
                <Input
                  id="token"
                  type="text"
                  placeholder="Token de acesso da API"
                  value={token}
                  onChange={(e) => setToken(e.target.value)}
                  maxLength={255}
                />
              </div>
            </>
          )}
          {!isAdminMode && (
            <div className="space-y-2">
              <Label htmlFor="instanceName">Nome da Instância</Label>
              <Input
                id="instanceName"
                placeholder="Ex: WhatsApp Principal"
                value={instanceName}
                onChange={(e) => setInstanceName(e.target.value)}
                onKeyDown={(e) => e.key === "Enter" && handleCreate()}
                maxLength={50}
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
