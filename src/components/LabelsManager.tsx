import { useState, useEffect } from 'react';
import { supabase } from '@/integrations/supabase/client';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Badge } from '@/components/ui/badge';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { toast } from 'sonner';
import { Tag, RefreshCw, Search, Loader2 } from 'lucide-react';

interface Label {
  id: string;
  instance_id: string;
  phone_number: string;
  label_id: string;
  label_name: string;
  created_at: string;
}

interface AvailableLabel {
  id: string;
  name: string;
  color: string;
}

interface LabelsManagerProps {
  instanceId: string;
  instanceName: string;
}

export function LabelsManager({ instanceId, instanceName }: LabelsManagerProps) {
  const [labels, setLabels] = useState<Label[]>([]);
  const [availableLabels, setAvailableLabels] = useState<AvailableLabel[]>([]);
  const [loading, setLoading] = useState(false);
  const [searchPhone, setSearchPhone] = useState('');

  const fetchLabels = async () => {
    setLoading(true);
    try {
      const { data: session } = await supabase.auth.getSession();
      if (!session?.session) return;

      const { data, error } = await supabase.functions.invoke('uazapi', {
        body: { action: 'get-instance-labels', instanceId }
      });

      if (error) throw error;
      setLabels(data.labels || []);
    } catch (error) {
      console.error('Error fetching labels:', error);
      toast.error('Erro ao buscar etiquetas');
    } finally {
      setLoading(false);
    }
  };

  const fetchAvailableLabels = async () => {
    try {
      const { data: session } = await supabase.auth.getSession();
      if (!session?.session) return;

      const { data, error } = await supabase.functions.invoke('uazapi', {
        body: { action: 'list-labels', instanceId }
      });

      if (error) throw error;
      
      // UAZAPI pode retornar labels em diferentes formatos
      const labelsArray = Array.isArray(data) ? data : data?.labels || [];
      setAvailableLabels(labelsArray);
    } catch (error) {
      console.error('Error fetching available labels:', error);
    }
  };

  useEffect(() => {
    fetchLabels();
    fetchAvailableLabels();

    // Subscribe to realtime updates
    const channel = supabase
      .channel(`contact_labels_${instanceId}`)
      .on(
        'postgres_changes',
        {
          event: '*',
          schema: 'public',
          table: 'contact_labels',
          filter: `instance_id=eq.${instanceId}`
        },
        () => {
          fetchLabels();
        }
      )
      .subscribe();

    return () => {
      supabase.removeChannel(channel);
    };
  }, [instanceId]);

  const filteredLabels = labels.filter(label => 
    label.phone_number.includes(searchPhone)
  );

  // Group labels by phone number
  const groupedByPhone = filteredLabels.reduce((acc, label) => {
    if (!acc[label.phone_number]) {
      acc[label.phone_number] = [];
    }
    acc[label.phone_number].push(label);
    return acc;
  }, {} as Record<string, Label[]>);

  const getLabelColor = (labelName: string) => {
    // Find matching available label for color
    const availableLabel = availableLabels.find(l => l.name === labelName || l.id === labelName);
    if (availableLabel?.color) {
      return availableLabel.color;
    }
    // Default colors based on common label names
    const colorMap: Record<string, string> = {
      'Atendimento Humano': 'bg-red-500',
      'VIP': 'bg-yellow-500',
      'Lead': 'bg-blue-500',
      'Cliente': 'bg-green-500',
    };
    return colorMap[labelName] || 'bg-primary';
  };

  return (
    <Card className="mt-4">
      <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-4">
        <CardTitle className="flex items-center gap-2 text-lg">
          <Tag className="h-5 w-5" />
          Etiquetas - {instanceName}
        </CardTitle>
        <Button 
          variant="outline" 
          size="sm" 
          onClick={() => { fetchLabels(); fetchAvailableLabels(); }}
          disabled={loading}
        >
          {loading ? <Loader2 className="h-4 w-4 animate-spin" /> : <RefreshCw className="h-4 w-4" />}
        </Button>
      </CardHeader>
      <CardContent>
        {/* Available Labels */}
        {availableLabels.length > 0 && (
          <div className="mb-4">
            <p className="text-sm text-muted-foreground mb-2">Etiquetas disponíveis na UAZAPI:</p>
            <div className="flex flex-wrap gap-2">
              {availableLabels.map((label) => (
                <Badge 
                  key={label.id} 
                  variant="outline"
                  className="text-xs"
                  style={label.color ? { backgroundColor: label.color, color: 'white' } : {}}
                >
                  {label.name || label.id}
                </Badge>
              ))}
            </div>
          </div>
        )}

        {/* Search */}
        <div className="relative mb-4">
          <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
          <Input
            placeholder="Buscar por telefone..."
            value={searchPhone}
            onChange={(e) => setSearchPhone(e.target.value)}
            className="pl-10"
          />
        </div>

        {/* Labels Table */}
        {loading ? (
          <div className="flex items-center justify-center py-8">
            <Loader2 className="h-6 w-6 animate-spin text-muted-foreground" />
          </div>
        ) : Object.keys(groupedByPhone).length === 0 ? (
          <div className="text-center py-8 text-muted-foreground">
            <Tag className="h-12 w-12 mx-auto mb-2 opacity-50" />
            <p>Nenhuma etiqueta encontrada</p>
            <p className="text-sm mt-1">
              Configure o webhook na UAZAPI para receber atualizações automáticas
            </p>
          </div>
        ) : (
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Telefone</TableHead>
                <TableHead>Etiquetas</TableHead>
                <TableHead>Última Atualização</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {Object.entries(groupedByPhone).map(([phone, phoneLabels]) => (
                <TableRow key={phone}>
                  <TableCell className="font-mono">{phone}</TableCell>
                  <TableCell>
                    <div className="flex flex-wrap gap-1">
                      {phoneLabels.map((label) => (
                        <Badge 
                          key={label.id} 
                          className={`${getLabelColor(label.label_name)} text-white text-xs`}
                        >
                          {label.label_name}
                        </Badge>
                      ))}
                    </div>
                  </TableCell>
                  <TableCell className="text-muted-foreground text-sm">
                    {new Date(phoneLabels[0].created_at).toLocaleString('pt-BR')}
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        )}

        {/* Webhook Info */}
        <div className="mt-4 p-3 bg-muted rounded-lg">
          <p className="text-sm font-medium">Configuração do Webhook</p>
          <p className="text-xs text-muted-foreground mt-1">
            Configure a URL abaixo no painel da UAZAPI para receber atualizações automáticas:
          </p>
          <code className="block mt-2 p-2 bg-background rounded text-xs break-all">
            https://kfdcmzawiflrojwqjtrg.supabase.co/functions/v1/uazapi-webhook
          </code>
          <p className="text-xs text-muted-foreground mt-2">
            Eventos recomendados: <code>labels.*</code>
          </p>
        </div>
      </CardContent>
    </Card>
  );
}
