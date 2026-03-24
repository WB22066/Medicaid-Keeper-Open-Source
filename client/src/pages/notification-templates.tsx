import { useState, useMemo } from "react";
import { useQuery } from "@tanstack/react-query";
import { Link } from "wouter";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Loader2, Mail, MessageSquare, Search, Plus, Edit, ArrowLeft } from "lucide-react";
import { getTemplatesByCategory, getTemplateMetadata } from "@/../../server/notification-template-config";
import { useToast } from "@/hooks/use-toast";
import TemplateEditor from "@/components/TemplateEditor";

interface NotificationTemplate {
  id: string;
  templateType: string;
  channel: 'email' | 'sms';
  language: string;
  stateCode: string;
  subject?: string;
  bodyHtml?: string;
  bodyText?: string;
  bodyTextShort?: string;
  bodyTextLong?: string;
  variablesSchema?: string[];
  isActive: boolean;
  createdAt: string;
  updatedAt: string;
}

// Supported languages for templates
const SUPPORTED_LANGUAGES = [
  { code: 'en', name: 'English', flag: '🇺🇸' },
  { code: 'es', name: 'Spanish', flag: '🇪🇸' },
  { code: 'zh', name: 'Chinese', flag: '🇨🇳' },
  { code: 'tl', name: 'Tagalog', flag: '🇵🇭' },
  { code: 'vi', name: 'Vietnamese', flag: '🇻🇳' },
  { code: 'ht', name: 'Haitian Creole', flag: '🇭🇹' },
];

type TemplateVersions = Record<string, NotificationTemplate | undefined>;

export default function NotificationTemplates() {
  const { toast } = useToast();
  const [searchQuery, setSearchQuery] = useState("");
  const [selectedVersions, setSelectedVersions] = useState<TemplateVersions | null>(null);
  const [editorOpen, setEditorOpen] = useState(false);

  // Fetch current user to determine permissions
  const { data: user } = useQuery<any>({
    queryKey: ["/api/user"],
  });

  // Auto-determine state based on user role
  const effectiveState = useMemo(() => {
    if (!user) return "Default";
    if (user.isAdmin) return "Default";
    if (user.userRole === 'state_portal' && user.assignedState) return user.assignedState;
    return "Default";
  }, [user]);

  // Fetch templates for effective state
  const { data: templates, isLoading: templatesLoading, refetch } = useQuery<NotificationTemplate[]>({
    queryKey: ["/api/templates", effectiveState],
    queryFn: async () => {
      const response = await fetch(`/api/templates?stateCode=${encodeURIComponent(effectiveState)}`);
      if (!response.ok) throw new Error('Failed to fetch templates');
      return response.json();
    },
    enabled: !!user,
  });

  // Get template metadata (categories, etc.)
  const templatesByCategory = getTemplatesByCategory();

  // Group templates by type (not by language) - show all templates
  const templatesByType: Record<string, TemplateVersions> = {};
  templates?.forEach(template => {
    const key = template.templateType;
    if (!templatesByType[key]) {
      templatesByType[key] = {};
    }
    templatesByType[key][template.language] = template;
  });

  // Filter by search query
  const filteredTemplatesByType = Object.entries(templatesByType).filter(([templateType]) => {
    return searchQuery === "" || 
      templateType.toLowerCase().includes(searchQuery.toLowerCase());
  }).reduce((acc, [key, value]) => {
    acc[key] = value;
    return acc;
  }, {} as Record<string, TemplateVersions>);

  // Group by category
  const categorizedTemplates: Record<string, TemplateVersions[]> = {};
  Object.entries(filteredTemplatesByType).forEach(([templateType, versions]) => {
    const metadata = getTemplateMetadata(templateType as any);
    if (metadata) {
      const category = metadata.category;
      if (!categorizedTemplates[category]) {
        categorizedTemplates[category] = [];
      }
      categorizedTemplates[category].push(versions);
    }
  });

  const handleEditTemplate = (versions: TemplateVersions) => {
    setSelectedVersions(versions);
    setEditorOpen(true);
  };

  const handleCloseEditor = () => {
    setEditorOpen(false);
    setSelectedVersions(null);
    refetch(); // Refresh templates after editing
  };

  if (!user) {
    return (
      <div className="flex items-center justify-center min-h-screen">
        <Loader2 className="h-8 w-8 animate-spin" />
      </div>
    );
  }

  // Check permissions
  const isAdmin = user.isAdmin;
  const isStatePortal = user.userRole === 'state_portal';
  
  if (!isAdmin && !isStatePortal) {
    return (
      <div className="container mx-auto py-8">
        <Card>
          <CardContent className="pt-6">
            <p className="text-center text-muted-foreground">
              You do not have permission to access notification templates.
            </p>
          </CardContent>
        </Card>
      </div>
    );
  }

  return (
    <div className="container mx-auto py-8 space-y-6">
      {/* Header */}
      <div className="space-y-2">
        <Link href={isAdmin ? "/admin" : "/state-dashboard"}>
          <Button variant="outline" size="sm" className="mb-4" data-testid="button-back-to-dashboard">
            <ArrowLeft className="w-4 h-4 mr-2" />
            Back to Dashboard
          </Button>
        </Link>
        <h1 className="text-3xl font-bold">Notification Templates</h1>
        <p className="text-muted-foreground">
          Customize email and SMS notification templates
        </p>
        <div className="flex items-center gap-2 pt-1">
          <Badge variant="outline" className="text-sm" data-testid="badge-state">
            Managing: {effectiveState === "Default" ? "Default (System-Wide)" : `${effectiveState} Templates`}
          </Badge>
        </div>
      </div>

      {/* Controls */}
      <Card>
        <CardHeader>
          <CardTitle>Search Templates</CardTitle>
          <CardDescription>
            Find templates by name
          </CardDescription>
        </CardHeader>
        <CardContent>
          <div className="space-y-2">
            <label className="text-sm font-medium">Search</label>
            <div className="relative">
              <Search className="absolute left-3 top-3 h-4 w-4 text-muted-foreground" />
              <Input
                placeholder="Search templates..."
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                className="pl-9"
                data-testid="input-search"
              />
            </div>
          </div>
        </CardContent>
      </Card>

      {/* Templates List */}
      {templatesLoading ? (
        <div className="flex items-center justify-center py-12">
          <Loader2 className="h-8 w-8 animate-spin" />
        </div>
      ) : Object.keys(categorizedTemplates).length === 0 ? (
        <Card>
          <CardContent className="pt-6">
            <p className="text-center text-muted-foreground">
              No templates found. Try adjusting your search.
            </p>
          </CardContent>
        </Card>
      ) : (
        <Tabs defaultValue="all" className="space-y-4">
          <TabsList>
            <TabsTrigger value="all">All Templates</TabsTrigger>
            {Object.keys(categorizedTemplates).map(category => (
              <TabsTrigger key={category} value={category}>
                {category}
              </TabsTrigger>
            ))}
          </TabsList>

          <TabsContent value="all" className="space-y-4">
            {Object.entries(categorizedTemplates).map(([category, templateVersions]) => (
              <div key={category} className="space-y-3">
                <h3 className="text-lg font-semibold">{category}</h3>
                <div className="space-y-2">
                  {templateVersions.map((versions, idx) => {
                    const template = versions.en || versions.es;
                    if (!template) return null;
                    const metadata = getTemplateMetadata(template.templateType as any);
                    return (
                      <div 
                        key={`${template.templateType}-${idx}`}
                        className="flex items-center justify-between p-4 border-b last:border-b-0 hover:bg-muted/50 transition-colors"
                      >
                        <div className="flex-1 min-w-0">
                          <div className="flex items-center gap-2">
                            {template.channel === 'email' ? (
                              <Mail className="h-4 w-4 text-blue-500 flex-shrink-0" />
                            ) : (
                              <MessageSquare className="h-4 w-4 text-green-500 flex-shrink-0" />
                            )}
                            <button
                              onClick={() => handleEditTemplate(versions)}
                              className="font-semibold text-sm hover:underline cursor-pointer text-left"
                              data-testid={`button-edit-${template.templateType}`}
                            >
                              {metadata?.displayName || template.templateType}
                            </button>
                          </div>
                          <p className="text-xs text-muted-foreground truncate">
                            {metadata?.description || ''}
                          </p>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            ))}
          </TabsContent>

          {Object.entries(categorizedTemplates).map(([category, templateVersions]) => (
            <TabsContent key={category} value={category} className="space-y-4">
              <div className="space-y-2">
                {templateVersions.map((versions, idx) => {
                  const template = versions.en || versions.es;
                  if (!template) return null;
                  const metadata = getTemplateMetadata(template.templateType as any);
                  return (
                    <div 
                      key={`${template.templateType}-${idx}`}
                      className="flex items-center justify-between p-4 border-b last:border-b-0 hover:bg-muted/50 transition-colors"
                    >
                      <div className="flex-1 min-w-0">
                        <div className="flex items-center gap-2">
                          {template.channel === 'email' ? (
                            <Mail className="h-4 w-4 text-blue-500 flex-shrink-0" />
                          ) : (
                            <MessageSquare className="h-4 w-4 text-green-500 flex-shrink-0" />
                          )}
                          <button
                            onClick={() => handleEditTemplate(versions)}
                            className="font-semibold text-sm hover:underline cursor-pointer text-left"
                            data-testid={`button-edit-${template.templateType}`}
                          >
                            {metadata?.displayName || template.templateType}
                          </button>
                        </div>
                        <p className="text-xs text-muted-foreground truncate">
                          {metadata?.description || ''}
                        </p>
                      </div>
                    </div>
                  );
                })}
              </div>
            </TabsContent>
          ))}
        </Tabs>
      )}

      {/* Template Editor */}
      {selectedVersions && (
        <TemplateEditor
          versions={selectedVersions}
          supportedLanguages={SUPPORTED_LANGUAGES}
          isOpen={editorOpen}
          onClose={handleCloseEditor}
          userRole={isAdmin ? 'admin' : 'state_portal'}
          userState={user?.assignedState}
        />
      )}
    </div>
  );
}
