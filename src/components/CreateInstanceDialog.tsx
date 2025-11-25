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
  console.log('[CreateInstanceDialog] RENDERIZADO com props:', { 
    controlledOpen, 
    userId, 
    isAdminMode 
  });

  const [internalOpen, setInternalOpen] = useState(false);
  const [instanceName, setInstanceName] = useState("");
  const [phoneNumber, setPhoneNumber] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [isLoading, setIsLoading] = useState(false);
  const { toast } = useToast();

  const open = controlledOpen !== undefined ? controlledOpen : internalOpen;
  const setOpen = onOpenChange || setInternalOpen;
  const isControlled = controlledOpen !== undefined;

  console.log('[CreateInstanceDialog] Estado computado:', { 
    open, 
    isControlled, 
    isAdminMode,
    email,
    password,
    instanceName
  });

  const handleCreate = async () => {
    console.log('[CreateInstanceDialog] ========== INICIANDO handleCreate ==========');
    console.log('[CreateInstanceDialog] Estado atual:', { 
      isAdminMode, 
      instanceName, 
      email, 
      password: password ? '***' : '(vazio)',
      userId 
    });
    
    if (!instanceName.trim()) {
      console.log('[CreateInstanceDialog] ERRO: Nome da instância vazio');
      return;
    }

    // Validate phone number
    const phoneRegex = /^\d{10,20}$/;
    if (!phoneRegex.test(phoneNumber.trim())) {
      console.log('[CreateInstanceDialog] ERRO: Número de telefone inválido');
      toast({
        title: "Número inválido",
        description: "O telefone deve conter apenas números (10-20 dígitos)",
        variant: "destructive",
      });
      return;
    }
    
    if (isAdminMode) {
      console.log('[CreateInstanceDialog] Modo ADMIN detectado - validando email e senha...');
      
      // Validate email
      if (!email.trim()) {
        console.log('[CreateInstanceDialog] ERRO: Email vazio');
        toast({
          title: "Campo obrigatório",
          description: "Email é obrigatório",
          variant: "destructive",
        });
        return;
      }

      const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
      if (!emailRegex.test(email)) {
        console.log('[CreateInstanceDialog] ERRO: Email inválido:', email);
        toast({
          title: "Email inválido",
          description: "Por favor, insira um email válido",
          variant: "destructive",
        });
        return;
      }

      // Validate password
      if (!password.trim() || password.length < 6) {
        console.log('[CreateInstanceDialog] ERRO: Senha inválida (tamanho:', password.length, ')');
        toast({
          title: "Senha inválida",
          description: "Senha deve ter no mínimo 6 caracteres",
          variant: "destructive",
        });
        return;
      }

      // Validate instance name length
      if (instanceName.trim().length > 50) {
        console.log('[CreateInstanceDialog] ERRO: Nome da instância muito longo');
        toast({
          title: "Nome muito longo",
          description: "Nome da instância deve ter no máximo 50 caracteres",
          variant: "destructive",
        });
        return;
      }
      
      console.log('[CreateInstanceDialog] ✅ Validações OK - prosseguindo...');
    }

    setIsLoading(true);
    try {
      if (onCreateInstance) {
        // Old API for backward compatibility
        await onCreateInstance(instanceName.trim());
      } else {
        let targetUserId = userId;

        // If admin mode, create user first using edge function
        if (isAdminMode) {
          console.log("[CreateInstanceDialog] Admin mode: Creating user via edge function...");
          
          const { data: createUserData, error: createUserError } = await supabase.functions.invoke("create-user", {
            body: {
              email: email.trim(),
              password: password,
            }
          });

          console.log("[CreateInstanceDialog] create-user response:", { data: createUserData, error: createUserError });

          if (createUserError) {
            console.error("[CreateInstanceDialog] Error from create-user function:", createUserError);
            toast({
              title: "Erro ao criar usuário",
              description: createUserError.message || "Não foi possível criar o usuário",
              variant: "destructive",
            });
            throw createUserError;
          }

          if (createUserData?.error) {
            console.error("[CreateInstanceDialog] Error in create-user response:", createUserData.error);
            
            // Handle specific error cases
            if (createUserData.error.includes("já está cadastrado")) {
              toast({
                title: "Email já cadastrado",
                description: "Este email já está em uso. Use outro email.",
                variant: "destructive",
              });
            } else {
              toast({
                title: "Erro ao criar usuário",
                description: createUserData.error,
                variant: "destructive",
              });
            }
            throw new Error(createUserData.error);
          }

          if (!createUserData?.userId) {
            console.error('[CreateInstanceDialog] No userId returned from create-user');
            toast({
              title: "Erro ao criar usuário",
              description: "Nenhum ID de usuário foi retornado",
              variant: "destructive",
            });
            throw new Error("Erro ao criar usuário");
          }

          const isExisting = createUserData.isExisting;
          console.log("[CreateInstanceDialog] User " + (isExisting ? "found" : "created") + " successfully with ID:", createUserData.userId);
          
          if (isExisting) {
            console.log("[CreateInstanceDialog] Reutilizando usuário existente");
          }
          
          targetUserId = createUserData.userId;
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
          number: phoneNumber.trim(),
          qrcode: true,
          userId: targetUserId,
        };

        console.log("[CreateInstanceDialog] Calling evolution-api with payload:", requestPayload);

        const response = await supabase.functions.invoke("evolution-api", {
          body: requestPayload,
        });

        console.log("[CreateInstanceDialog] evolution-api response:", { data: response.data, error: response.error });

        if (response.error) {
          console.error("[CreateInstanceDialog] Evolution API error:", response.error);
          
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
          console.error("[CreateInstanceDialog] Evolution API returned error in data:", response.data.error);
          toast({
            title: "Erro ao criar instância",
            description: response.data.error,
            variant: "destructive",
          });
          throw new Error(response.data.error);
        }

        toast({
          title: "Sucesso!",
          description: isAdminMode 
            ? (response.data?.isExisting 
                ? "Instância criada para o usuário existente" 
                : "Usuário e instância criados com sucesso")
            : "Instância criada com sucesso",
        });

        if (onInstanceCreated) {
          onInstanceCreated();
        }
      }

      setInstanceName("");
      setPhoneNumber("");
      setEmail("");
      setPassword("");
      setOpen(false);
    } catch (error: any) {
      console.error("[CreateInstanceDialog] Error creating instance:", error);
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
          {isAdminMode && (
            <div className="bg-primary/10 text-primary px-3 py-2 rounded text-sm mt-2">
              🔧 Modo Admin Ativo - Criação de Usuário Habilitada
            </div>
          )}
        </DialogHeader>
        <div className="space-y-4 py-4">
          {isAdminMode && (
            <>
              <div className="space-y-2">
                <Label htmlFor="email">E-mail</Label>
                <Input
                  id="email"
                  type="email"
                  placeholder="usuario@email.com"
                  value={email}
                  onChange={(e) => {
                    console.log('[CreateInstanceDialog] Email alterado:', e.target.value);
                    setEmail(e.target.value);
                  }}
                />
              </div>
              <div className="space-y-2">
                <Label htmlFor="password">Senha</Label>
                <Input
                  id="password"
                  type="password"
                  placeholder="Mínimo 6 caracteres"
                  value={password}
                  onChange={(e) => {
                    console.log('[CreateInstanceDialog] Senha alterada:', e.target.value);
                    setPassword(e.target.value);
                  }}
                />
              </div>
              <div className="space-y-2">
                <Label htmlFor="instanceName">Nome da Instância</Label>
                <Input
                  id="instanceName"
                  placeholder="Ex: WhatsApp Principal"
                  value={instanceName}
                  onChange={(e) => {
                    console.log('[CreateInstanceDialog] Nome da instância alterado:', e.target.value);
                    setInstanceName(e.target.value);
                  }}
                  maxLength={50}
                />
              </div>
              <div className="space-y-2">
                <Label htmlFor="phoneNumber">Número de Telefone</Label>
                <Input
                  id="phoneNumber"
                  type="tel"
                  placeholder="Ex: 5561999999999"
                  value={phoneNumber}
                  onChange={(e) => {
                    console.log('[CreateInstanceDialog] Telefone alterado:', e.target.value);
                    setPhoneNumber(e.target.value);
                  }}
                  maxLength={20}
                />
                <p className="text-xs text-muted-foreground">
                  Formato: código do país + DDD + número (sem espaços ou caracteres especiais)
                </p>
              </div>
            </>
          )}
          {!isAdminMode && (
            <>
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
                <Label htmlFor="phoneNumber">Número de Telefone</Label>
                <Input
                  id="phoneNumber"
                  type="tel"
                  placeholder="Ex: 5561999999999"
                  value={phoneNumber}
                  onChange={(e) => setPhoneNumber(e.target.value)}
                  onKeyDown={(e) => e.key === "Enter" && handleCreate()}
                  maxLength={20}
                />
                <p className="text-xs text-muted-foreground">
                  Formato: código do país + DDD + número (sem espaços ou caracteres especiais)
                </p>
              </div>
            </>
          )}
          <Button
            onClick={() => {
              console.log('[CreateInstanceDialog] Botão "Criar" clicado!');
              handleCreate();
            }}
            disabled={
              !instanceName.trim() || 
              !phoneNumber.trim() ||
              isLoading || 
              (isAdminMode && (!email.trim() || !password.trim()))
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
