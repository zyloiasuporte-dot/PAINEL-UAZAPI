import { useState, useEffect } from "react";
import { useNavigate } from "react-router-dom";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { useToast } from "@/hooks/use-toast";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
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
import { CreateInstanceDialog } from "@/components/CreateInstanceDialog";
import { Loader2, LogOut, Trash2, Plus, RefreshCw } from "lucide-react";

interface UserProfile {
  id: string;
  full_name: string | null;
  email: string | null;
  role: string;
}

interface Instance {
  id: string;
  instance_name: string;
  user_id: string;
  created_at: string;
  connectionStatus?: string;
}

export default function Admin() {
  const [loading, setLoading] = useState(true);
  const [users, setUsers] = useState<UserProfile[]>([]);
  const [instances, setInstances] = useState<Record<string, Instance[]>>({});
  const [selectedUserId, setSelectedUserId] = useState<string | null>(null);
  const [deleteDialog, setDeleteDialog] = useState<{ open: boolean; instanceName: string }>({ open: false, instanceName: "" });
  const navigate = useNavigate();
  const { toast } = useToast();

  useEffect(() => {
    // Set up auth state listener FIRST
    const { data: { subscription } } = supabase.auth.onAuthStateChange(
      async (event, session) => {
        if (!session) {
          navigate("/auth");
          return;
        }
        
        // Verify admin access when session changes
        await verifyAdminAndLoad(session.user.id);
      }
    );

    // THEN check for existing session
    supabase.auth.getSession().then(async ({ data: { session } }) => {
      if (!session) {
        navigate("/auth");
        return;
      }
      
      await verifyAdminAndLoad(session.user.id);
    });

    return () => subscription.unsubscribe();
  }, [navigate]);

  const verifyAdminAndLoad = async (userId: string) => {
    try {
      const { data: isAdmin, error } = await supabase.rpc('has_role', {
        _user_id: userId,
        _role: 'admin'
      });

      if (error) {
        console.error("Error checking admin role:", error);
        throw error;
      }

      if (!isAdmin) {
        toast({
          title: "Acesso negado",
          description: "Você não tem permissão para acessar esta página",
          variant: "destructive",
        });
        navigate("/");
        return;
      }

      // If admin, load users
      await fetchUsers();
    } catch (error) {
      console.error("Error verifying admin access:", error);
      navigate("/auth");
    } finally {
      setLoading(false);
    }
  };

  const fetchUsers = async () => {
    console.log("🔄 Starting fetchUsers...");
    setLoading(true);
    try {
      // Call edge function to get users with emails
      console.log("📞 Calling get-users edge function...");
      const { data: usersData, error: usersError } = await supabase.functions.invoke("get-users");

      if (usersError) {
        console.error("❌ Error fetching users from edge function:", usersError);
        throw usersError;
      }

      if (usersData?.error) {
        console.error("❌ Error from get-users function response:", usersData.error);
        throw new Error(usersData.error);
      }

      console.log("✅ Successfully loaded users:", usersData?.length || 0, "users");
      console.log("📊 Users data:", usersData);
      setUsers(usersData || []);

      // Fetch all instances from database
      const { data: instancesData, error: instancesError } = await supabase
        .from("instances")
        .select("*")
        .order("created_at", { ascending: false });

      if (instancesError) throw instancesError;

      // Fetch status for all instances from Evolution API
      const { data: evolutionData, error: evolutionError } = await supabase.functions.invoke("evolution-api", {
        body: { action: "list" }
      });

      if (evolutionError) {
        console.error("Error fetching Evolution API status:", evolutionError);
      }

      // Create a map of instance status from Evolution API
      const statusMap: Record<string, string> = {};
      if (evolutionData && Array.isArray(evolutionData)) {
        evolutionData.forEach((inst: any) => {
          statusMap[inst.name] = inst.connectionStatus;
        });
      }

      // Group instances by user_id and add connection status
      const instancesByUser: Record<string, Instance[]> = {};
      instancesData.forEach((instance) => {
        if (!instancesByUser[instance.user_id]) {
          instancesByUser[instance.user_id] = [];
        }
        instancesByUser[instance.user_id].push({
          ...instance,
          connectionStatus: statusMap[instance.instance_name] || 'close'
        });
      });

      console.log("✅ Loaded instances by user with status:", instancesByUser);
      setInstances(instancesByUser);
    } catch (error) {
      console.error("❌ Error in fetchUsers:", error);
      toast({
        title: "Erro",
        description: error instanceof Error ? error.message : "Não foi possível carregar os usuários",
        variant: "destructive",
      });
    } finally {
      setLoading(false);
    }
  };

  const handleDeleteInstance = async () => {
    try {
      const { data: { session } } = await supabase.auth.getSession();
      if (!session) return;

      const response = await supabase.functions.invoke("evolution-api", {
        body: {
          action: "delete",
          instanceName: deleteDialog.instanceName,
          userId: session.user.id,
        },
      });

      if (response.error) throw response.error;

      toast({
        title: "Sucesso",
        description: "Instância removida com sucesso",
      });

      setDeleteDialog({ open: false, instanceName: "" });
      await fetchUsers();
    } catch (error) {
      console.error("Error deleting instance:", error);
      toast({
        title: "Erro",
        description: "Não foi possível remover a instância",
        variant: "destructive",
      });
      setDeleteDialog({ open: false, instanceName: "" });
    }
  };

  const handleLogout = async () => {
    await supabase.auth.signOut();
    navigate("/auth");
  };

  const handleInstanceCreated = () => {
    setSelectedUserId(null);
    fetchUsers();
  };

  // Realtime subscription for instances updates
  useEffect(() => {
    if (loading) return;

    const channel = supabase
      .channel('admin-instances-changes')
      .on(
        'postgres_changes',
        {
          event: '*',
          schema: 'public',
          table: 'instances'
        },
        () => {
          console.log('Instance changed, refreshing admin panel...');
          fetchUsers();
        }
      )
      .subscribe();

    return () => {
      supabase.removeChannel(channel);
    };
  }, [loading]);

  if (loading) {
    return (
      <div className="min-h-screen flex items-center justify-center">
        <Loader2 className="h-8 w-8 animate-spin text-primary" />
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-background p-4 md:p-8">
      <div className="max-w-7xl mx-auto">
        <div className="flex flex-col md:flex-row md:justify-between md:items-center gap-4 mb-6 md:mb-8">
          <div>
            <h1 className="text-xl md:text-4xl font-bold text-foreground">
              Minhas instâncias Zylo
            </h1>
            <p className="text-muted-foreground mt-1 text-sm md:text-base hidden md:block">
              Gerencie usuários e instâncias
            </p>
          </div>
          <div className="flex flex-col md:flex-row items-stretch md:items-center gap-2 w-full md:w-auto">
            <Button
              onClick={() => setSelectedUserId("NEW_USER")}
              className="bg-primary hover:bg-primary/90 w-full md:w-auto"
            >
              <Plus className="h-4 w-4 mr-2" />
              Adicionar Novo Usuário e Instância
            </Button>
            <Button 
              onClick={fetchUsers} 
              variant="outline" 
              className="w-full md:w-auto"
              disabled={loading}
            >
              {loading ? (
                <Loader2 className="h-4 w-4 mr-2 animate-spin" />
              ) : (
                <RefreshCw className="h-4 w-4 mr-2" />
              )}
              Recarregar
            </Button>
            <Button onClick={handleLogout} variant="outline" className="w-full md:w-auto">
              <LogOut className="h-4 w-4 mr-2" />
              Sair
            </Button>
          </div>
        </div>

        <Card>
          <CardHeader>
            <CardTitle className="text-lg md:text-2xl">Usuários e Instâncias</CardTitle>
            <CardDescription className="text-sm">
              Lista de todos os usuários e suas instâncias
            </CardDescription>
          </CardHeader>
          <CardContent className="overflow-x-auto">
            <Table className="min-w-[640px]">
              <TableHeader>
                <TableRow>
                  <TableHead>Nome</TableHead>
                  <TableHead>Email</TableHead>
                  <TableHead>Função</TableHead>
                  <TableHead>Instâncias</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {users.map((user) => {
                  const userInstances = instances[user.id] || [];
                  return (
                    <TableRow key={user.id}>
                      <TableCell className="font-medium">
                        {user.full_name || "Sem nome"}
                      </TableCell>
                      <TableCell className="text-muted-foreground text-sm">
                        {user.email || "Email não disponível"}
                      </TableCell>
                      <TableCell>
                        <span
                          className={`px-2 py-1 rounded text-xs ${
                            user.role === "admin"
                              ? "bg-primary/10 text-primary"
                              : "bg-muted text-muted-foreground"
                          }`}
                        >
                          {user.role}
                        </span>
                      </TableCell>
                      <TableCell>
                        {userInstances.length > 0 ? (
                          <div className="space-y-1">
                            {userInstances.map((instance) => (
                              <div
                                key={instance.id}
                                className="flex items-center justify-between gap-2 p-2 bg-muted/50 rounded"
                              >
                                <div className="flex items-center gap-2">
                                  <span className="text-sm">
                                    {instance.instance_name}
                                  </span>
                                  <span className={`px-2 py-0.5 rounded text-xs ${
                                    instance.connectionStatus === 'open'
                                      ? "bg-green-500/10 text-green-500" 
                                      : "bg-red-500/10 text-red-500"
                                  }`}>
                                    {instance.connectionStatus === 'open' ? "Conectado" : "Desconectado"}
                                  </span>
                                </div>
                                <Button
                                  size="sm"
                                  variant="ghost"
                                  className="min-h-[44px] min-w-[44px]"
                                  onClick={() =>
                                    setDeleteDialog({ open: true, instanceName: instance.instance_name })
                                  }
                                >
                                  <Trash2 className="h-4 w-4 text-destructive" />
                                </Button>
                              </div>
                            ))}
                          </div>
                        ) : (
                          <span className="text-muted-foreground text-sm">
                            Nenhuma instância
                          </span>
                        )}
                      </TableCell>
                    </TableRow>
                  );
                })}
              </TableBody>
            </Table>
          </CardContent>
        </Card>
      </div>

      <CreateInstanceDialog
        open={!!selectedUserId}
        onOpenChange={(open) => !open && setSelectedUserId(null)}
        onInstanceCreated={handleInstanceCreated}
        userId={selectedUserId === "NEW_USER" ? undefined : selectedUserId}
        isAdminMode={selectedUserId === "NEW_USER"}
      />

      <AlertDialog open={deleteDialog.open} onOpenChange={(open) => setDeleteDialog({ ...deleteDialog, open })}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Confirmar exclusão</AlertDialogTitle>
            <AlertDialogDescription>
              Tem certeza que deseja excluir a instância "{deleteDialog.instanceName}"? Esta ação não pode ser desfeita.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancelar</AlertDialogCancel>
            <AlertDialogAction onClick={handleDeleteInstance} className="bg-destructive text-destructive-foreground hover:bg-destructive/90">
              Excluir
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}
