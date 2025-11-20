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
import { CreateInstanceDialog } from "@/components/CreateInstanceDialog";
import { Loader2, LogOut, Trash2, Plus, Home } from "lucide-react";

interface UserProfile {
  id: string;
  user_id: string;
  full_name: string | null;
  email: string | null;
  role: string;
}

interface Instance {
  id: string;
  instance_name: string;
  user_id: string;
  created_at: string;
}

export default function Admin() {
  const [loading, setLoading] = useState(true);
  const [users, setUsers] = useState<UserProfile[]>([]);
  const [instances, setInstances] = useState<Record<string, Instance[]>>({});
  const [selectedUserId, setSelectedUserId] = useState<string | null>(null);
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
    try {
      // Fetch all users from auth.users to get emails
      const { data, error: authError } = await supabase.auth.admin.listUsers();

      if (authError) {
        console.error("Error fetching auth users:", authError);
        throw authError;
      }

      const authUsers = data?.users || [];

      // Fetch all profiles
      const { data: profilesData, error: profilesError } = await supabase
        .from("profiles")
        .select("id, user_id, full_name");

      if (profilesError) throw profilesError;

      // Fetch all roles
      const { data: rolesData, error: rolesError } = await supabase
        .from("user_roles")
        .select("user_id, role");

      if (rolesError) throw rolesError;

      // Combine auth users with profiles and roles
      const usersWithRoles = profilesData.map((profile) => {
        const authUser = authUsers.find((u) => u.id === profile.user_id);
        const userRole = rolesData.find((r) => r.user_id === profile.user_id);
        return {
          ...profile,
          email: authUser?.email || null,
          role: userRole?.role || "client",
        };
      });

      console.log("Loaded users with roles:", usersWithRoles);
      setUsers(usersWithRoles);

      // Fetch all instances
      const { data: instancesData, error: instancesError } = await supabase
        .from("instances")
        .select("*")
        .order("created_at", { ascending: false });

      if (instancesError) throw instancesError;

      // Group instances by user_id
      const instancesByUser: Record<string, Instance[]> = {};
      instancesData.forEach((instance) => {
        if (!instancesByUser[instance.user_id]) {
          instancesByUser[instance.user_id] = [];
        }
        instancesByUser[instance.user_id].push(instance);
      });

      console.log("Loaded instances by user:", instancesByUser);
      setInstances(instancesByUser);
    } catch (error) {
      console.error("Error fetching users:", error);
      toast({
        title: "Erro",
        description: "Não foi possível carregar os usuários",
        variant: "destructive",
      });
    }
  };

  const handleDeleteInstance = async (instanceName: string) => {
    try {
      const { data: { session } } = await supabase.auth.getSession();
      if (!session) return;

      const response = await supabase.functions.invoke("evolution-api", {
        body: {
          action: "delete",
          instanceName,
          userId: session.user.id,
        },
      });

      if (response.error) throw response.error;

      toast({
        title: "Sucesso",
        description: "Instância removida com sucesso",
      });

      await fetchUsers();
    } catch (error) {
      console.error("Error deleting instance:", error);
      toast({
        title: "Erro",
        description: "Não foi possível remover a instância",
        variant: "destructive",
      });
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

  if (loading) {
    return (
      <div className="min-h-screen flex items-center justify-center">
        <Loader2 className="h-8 w-8 animate-spin text-primary" />
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-background p-8">
      <div className="max-w-7xl mx-auto">
        <div className="flex justify-between items-center mb-8">
          <div>
            <h1 className="text-4xl font-bold text-foreground">
              Minhas instâncias Zylow
            </h1>
            <p className="text-muted-foreground mt-2">
              Gerencie usuários e instâncias
            </p>
          </div>
          <div className="flex items-center gap-2">
            <Button onClick={() => navigate("/")} variant="outline">
              <Home className="h-4 w-4 mr-2" />
              Dashboard
            </Button>
            <Button onClick={handleLogout} variant="outline">
              <LogOut className="h-4 w-4 mr-2" />
              Sair
            </Button>
          </div>
        </div>

        <Card>
          <CardHeader>
            <div className="flex items-center justify-between">
              <div>
                <CardTitle>Usuários e Instâncias</CardTitle>
                <CardDescription>
                  Lista de todos os usuários e suas instâncias
                </CardDescription>
              </div>
              <Button
                onClick={() => setSelectedUserId("NEW_USER")}
                className="bg-primary hover:bg-primary/90"
              >
                <Plus className="h-4 w-4 mr-2" />
                Adicionar Novo Usuário e Instância
              </Button>
            </div>
          </CardHeader>
          <CardContent>
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Nome</TableHead>
                  <TableHead>Email</TableHead>
                  <TableHead>Função</TableHead>
                  <TableHead>Status</TableHead>
                  <TableHead>Instâncias</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {users.map((user) => {
                  const userInstances = instances[user.user_id] || [];
                  const hasConnectedInstance = userInstances.some(inst => inst.instance_name);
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
                        <span className={`px-2 py-1 rounded text-xs ${
                          hasConnectedInstance 
                            ? "bg-green-500/10 text-green-500" 
                            : "bg-red-500/10 text-red-500"
                        }`}>
                          {hasConnectedInstance ? "Conectado" : "Desconectado"}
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
                                <span className="text-sm">
                                  {instance.instance_name}
                                </span>
                                <Button
                                  size="sm"
                                  variant="ghost"
                                  onClick={() =>
                                    handleDeleteInstance(instance.instance_name)
                                  }
                                >
                                  <Trash2 className="h-3 w-3 text-destructive" />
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
    </div>
  );
}
