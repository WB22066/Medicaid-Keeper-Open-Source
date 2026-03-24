import { useState, useRef, useMemo } from 'react';
import { useMutation, useQueryClient } from '@tanstack/react-query';

// Import TinyMCE
import 'tinymce/tinymce';
import 'tinymce/models/dom/model';
import 'tinymce/themes/silver';
import 'tinymce/icons/default';
import 'tinymce/skins/ui/oxide/skin.css';

// Import plugins
import 'tinymce/plugins/advlist';
import 'tinymce/plugins/autolink';
import 'tinymce/plugins/lists';
import 'tinymce/plugins/link';
import 'tinymce/plugins/charmap';
import 'tinymce/plugins/anchor';
import 'tinymce/plugins/searchreplace';
import 'tinymce/plugins/visualblocks';
import 'tinymce/plugins/code';
import 'tinymce/plugins/fullscreen';
import 'tinymce/plugins/table';
import 'tinymce/plugins/wordcount';

// Content styles
import contentCss from 'tinymce/skins/content/default/content.css?inline';
import contentUiCss from 'tinymce/skins/ui/oxide/content.css?inline';

import { Editor as TinyMCEEditor } from '@tinymce/tinymce-react';
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { Separator } from '@/components/ui/separator';
import { ScrollArea } from '@/components/ui/scroll-area';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { AlertCircle, Save, X, RotateCcw, Languages, Loader2, Eye } from 'lucide-react';
import { Alert, AlertDescription } from '@/components/ui/alert';
import { useToast } from '@/hooks/use-toast';
import { apiRequest } from '@/lib/queryClient';
import Handlebars from 'handlebars';
import { TEMPLATE_METADATA } from '@/lib/template-metadata';

interface NotificationTemplate {
  id: string;
  templateType: string;
  channel: 'email' | 'sms';
  language: string;
  stateCode: string;
  subject?: string;
  bodyHtml?: string;
  bodyText?: string;
  variablesSchema?: string[];
  isActive: boolean;
}

interface SupportedLanguage {
  code: string;
  name: string;
  flag: string;
}

interface TemplateEditorProps {
  versions: Record<string, NotificationTemplate | undefined>;
  supportedLanguages: SupportedLanguage[];
  isOpen: boolean;
  onClose: () => void;
  userRole: 'admin' | 'state_portal';
  userState?: string;
}

export default function TemplateEditor({ 
  versions,
  supportedLanguages,
  isOpen, 
  onClose,
  userRole,
  userState,
}: TemplateEditorProps) {
  const { toast } = useToast();
  const queryClient = useQueryClient();
  const editorRefEN = useRef<any>(null);
  const editorRefTarget = useRef<any>(null);

  // Get English template as the reference
  const templateEN = versions['en'];
  const templateType = templateEN?.templateType || Object.values(versions).find(v => v)?.templateType || '';
  const channel = templateEN?.channel || Object.values(versions).find(v => v)?.channel || 'email';
  const stateCode = templateEN?.stateCode || Object.values(versions).find(v => v)?.stateCode || 'Default';
  
  // Non-English languages for the dropdown
  const targetLanguages = supportedLanguages.filter(lang => lang.code !== 'en');
  
  // Selected target language (default to first non-English language)
  const [selectedTargetLang, setSelectedTargetLang] = useState(targetLanguages[0]?.code || 'es');
  
  // Get the target template
  const templateTarget = versions[selectedTargetLang];
  
  // Map database properties to component props
  const emailContent_initial_en = templateEN?.bodyHtml || '';
  const smsContent_initial_en = templateEN?.bodyText || '';
  const emailContent_initial_target = templateTarget?.bodyHtml || '';
  const smsContent_initial_target = templateTarget?.bodyText || '';
  const variables_initial = templateEN?.variablesSchema || [];
  
  // Parse variables_schema if it's a string (from database)
  const parsedVariables = typeof variables_initial === 'string' 
    ? JSON.parse(variables_initial) 
    : variables_initial;

  // Content state for English (reference, read-only display but can be edited)
  const [emailContentEN, setEmailContentEN] = useState(emailContent_initial_en);
  const [smsContentEN, setSmsContentEN] = useState(smsContent_initial_en);
  
  // Content state for target language (editable)
  const [targetContentMap, setTargetContentMap] = useState<Record<string, { email: string; sms: string }>>(() => {
    const initial: Record<string, { email: string; sms: string }> = {};
    targetLanguages.forEach(lang => {
      const template = versions[lang.code];
      initial[lang.code] = {
        email: template?.bodyHtml || '',
        sms: template?.bodyText || '',
      };
    });
    return initial;
  });
  
  const [showResetConfirm, setShowResetConfirm] = useState(false);
  const [showPreview, setShowPreview] = useState(false);
  const [isTranslating, setIsTranslating] = useState(false);

  // Get current target content
  const emailContentTarget = targetContentMap[selectedTargetLang]?.email || '';
  const smsContentTarget = targetContentMap[selectedTargetLang]?.sms || '';

  const metadata = TEMPLATE_METADATA[templateType];
  const variables = parsedVariables || [];

  // Generate sample data for preview
  const sampleData = useMemo(() => {
    const data: Record<string, string> = {};
    variables.forEach((varName: string) => {
      const varMetadata = metadata?.variables?.[varName];
      data[varName] = varMetadata?.example || `[${varName}]`;
    });
    return data;
  }, [variables, metadata]);

  // Helper function to render preview content
  const renderPreview = (content: string) => {
    try {
      if (!content || content.trim() === '') {
        return channel === 'email' 
          ? '<p class="text-muted-foreground italic">No content yet.</p>'
          : 'No content yet.';
      }
      const compiledTemplate = Handlebars.compile(content, { strict: false });
      return compiledTemplate(sampleData);
    } catch (error: any) {
      const errorMsg = error?.message || 'Invalid template syntax';
      return channel === 'email' 
        ? `<p class="text-destructive">Preview error: ${errorMsg}</p>`
        : `Preview error: ${errorMsg}`;
    }
  };

  // Render preview for English
  const englishPreview = useMemo(() => {
    const content = channel === 'email' ? emailContentEN : smsContentEN;
    return renderPreview(content);
  }, [emailContentEN, smsContentEN, sampleData, channel]);

  // Render preview for target language
  const targetPreview = useMemo(() => {
    const content = channel === 'email' ? emailContentTarget : smsContentTarget;
    return renderPreview(content);
  }, [emailContentTarget, smsContentTarget, sampleData, channel]);

  // Insert variable into target editor
  const insertVariable = (varName: string) => {
    const varTag = `{{${varName}}}`;
    
    if (channel === 'email' && editorRefTarget.current) {
      editorRefTarget.current.insertContent(varTag);
    } else if (channel === 'sms') {
      const textarea = document.getElementById('sms-editor-target') as HTMLTextAreaElement;
      if (textarea) {
        const start = textarea.selectionStart;
        const end = textarea.selectionEnd;
        const currentContent = smsContentTarget;
        const newContent = currentContent.substring(0, start) + varTag + currentContent.substring(end);
        setTargetContentMap(prev => ({
          ...prev,
          [selectedTargetLang]: { ...prev[selectedTargetLang], sms: newContent }
        }));
        setTimeout(() => {
          textarea.focus();
          textarea.setSelectionRange(start + varTag.length, start + varTag.length);
        }, 0);
      }
    }
  };

  // Auto-translate from English to target language
  const handleAutoTranslate = async () => {
    const sourceContent = channel === 'email' ? emailContentEN : smsContentEN;
    
    if (!sourceContent.trim()) {
      toast({
        title: 'Nothing to translate',
        description: 'English content is empty',
        variant: 'destructive',
      });
      return;
    }

    setIsTranslating(true);
    try {
      const response = await apiRequest('POST', '/api/templates/translate', {
        text: sourceContent,
        sourceLanguage: 'en',
        targetLanguage: selectedTargetLang,
      });
      
      const data = await response.json();
      
      if (data.translatedText) {
        setTargetContentMap(prev => ({
          ...prev,
          [selectedTargetLang]: {
            ...prev[selectedTargetLang],
            [channel === 'email' ? 'email' : 'sms']: data.translatedText
          }
        }));
        
        toast({
          title: 'Translation complete',
          description: data.usedFallback 
            ? 'Translation API unavailable, copied original text' 
            : 'Content translated successfully. You can now edit to fine-tune.',
        });
      }
    } catch (error: any) {
      toast({
        title: 'Translation failed',
        description: error.message || 'Failed to translate content',
        variant: 'destructive',
      });
    } finally {
      setIsTranslating(false);
    }
  };

  // Save mutation for English
  const saveEnglishMutation = useMutation({
    mutationFn: async () => {
      if (!templateEN) return null;
      const updatePayload: any = {};
      if (channel === 'email') {
        updatePayload.bodyHtml = emailContentEN;
      } else if (channel === 'sms') {
        updatePayload.bodyText = smsContentEN;
      }
      return apiRequest('PATCH', `/api/templates/${templateEN.id}`, updatePayload);
    },
    onError: (error: any) => {
      toast({
        title: 'Save failed (English)',
        description: error.message || 'Failed to save English template',
        variant: 'destructive',
      });
    },
  });

  // Save mutation for target language (update existing)
  const saveTargetMutation = useMutation({
    mutationFn: async () => {
      if (!templateTarget) return null;
      const updatePayload: any = {};
      if (channel === 'email') {
        updatePayload.bodyHtml = emailContentTarget;
      } else if (channel === 'sms') {
        updatePayload.bodyText = smsContentTarget;
      }
      return apiRequest('PATCH', `/api/templates/${templateTarget.id}`, updatePayload);
    },
    onError: (error: any) => {
      toast({
        title: 'Save failed',
        description: error.message || 'Failed to save template',
        variant: 'destructive',
      });
    },
  });

  // Create mutation for new language template
  const createTargetMutation = useMutation({
    mutationFn: async () => {
      const createPayload: any = {
        templateType,
        channel,
        language: selectedTargetLang,
        stateCode,
      };
      if (channel === 'email') {
        createPayload.bodyHtml = emailContentTarget;
      } else if (channel === 'sms') {
        createPayload.bodyText = smsContentTarget;
      }
      return apiRequest('POST', '/api/templates', createPayload);
    },
    onError: (error: any) => {
      toast({
        title: 'Create failed',
        description: error.message || 'Failed to create template',
        variant: 'destructive',
      });
    },
  });

  // Save all changes
  const handleSaveAll = async () => {
    try {
      const promises = [];
      
      // Save English if it exists and has changed
      if (templateEN) {
        promises.push(saveEnglishMutation.mutateAsync());
      }
      
      // Save or create target language template
      const hasTargetContent = channel === 'email' 
        ? emailContentTarget.trim().length > 0 
        : smsContentTarget.trim().length > 0;
      
      if (templateTarget) {
        // Update existing template
        promises.push(saveTargetMutation.mutateAsync());
      } else if (hasTargetContent) {
        // Create new template if there's content
        promises.push(createTargetMutation.mutateAsync());
      }
      
      await Promise.all(promises);
      
      queryClient.invalidateQueries({ queryKey: ['/api/templates'] });
      toast({
        title: 'Templates saved',
        description: templateTarget 
          ? 'Your changes have been saved successfully.'
          : `${selectedLangInfo?.name} template created successfully.`,
      });
      onClose();
    } catch (error) {
      // Individual errors are handled by mutation onError
    }
  };

  // Reset mutation
  const resetMutation = useMutation({
    mutationFn: async () => {
      if (!templateTarget) return null;
      return apiRequest('POST', `/api/templates/${templateTarget.id}/reset`, {});
    },
    onSuccess: (data: any) => {
      if (data) {
        queryClient.invalidateQueries({ queryKey: ['/api/templates'] });
        setTargetContentMap(prev => ({
          ...prev,
          [selectedTargetLang]: {
            email: data.bodyHtml || '',
            sms: data.bodyText || '',
          }
        }));
        toast({
          title: 'Template reset',
          description: 'Template has been reset to default.',
        });
      }
      setShowResetConfirm(false);
    },
    onError: (error: any) => {
      toast({
        title: 'Reset failed',
        description: error.message || 'Failed to reset template',
        variant: 'destructive',
      });
    },
  });

  const handleReset = () => {
    setShowResetConfirm(true);
  };

  const confirmReset = () => {
    resetMutation.mutate();
  };

  const smsCharCount = smsContentTarget.length;
  const smsSegments = Math.ceil(smsCharCount / 160);

  const selectedLangInfo = supportedLanguages.find(l => l.code === selectedTargetLang);

  return (
    <>
      <Dialog open={isOpen} onOpenChange={onClose}>
        <DialogContent className="max-w-[95vw] h-[90vh] flex flex-col">
          <DialogHeader>
            <DialogTitle className="flex items-center justify-between">
              <div>
                <div className="text-xl font-semibold">{metadata?.name || templateType}</div>
                <div className="text-sm font-normal text-muted-foreground mt-1">
                  {stateCode} • {channel === 'email' ? 'Email' : 'SMS'}
                </div>
              </div>
              <Button
                variant="ghost"
                size="icon"
                onClick={onClose}
                data-testid="button-close-editor"
              >
                <X className="h-4 w-4" />
              </Button>
            </DialogTitle>
          </DialogHeader>

          {/* Variable Picker - Full Width */}
          <div className="space-y-2 mb-4">
            <Label className="text-xs text-muted-foreground">Available Variables (click to insert into target editor)</Label>
            <ScrollArea className="h-12 border rounded-md p-2">
              <div className="flex flex-wrap gap-1">
                {variables.length > 0 ? (
                  variables.map((varName: string) => {
                    const varMetadata = metadata?.variables?.[varName];
                    return (
                      <Badge
                        key={varName}
                        variant="outline"
                        className="cursor-pointer hover:bg-secondary/80 transition-colors text-xs"
                        onClick={() => insertVariable(varName)}
                        title={varMetadata?.description}
                        data-testid={`badge-variable-${varName}`}
                      >
                        {`{{${varName}}}`}
                      </Badge>
                    );
                  })
                ) : (
                  <p className="text-xs text-muted-foreground">No variables available</p>
                )}
              </div>
            </ScrollArea>
          </div>

          <div className="flex-1 grid grid-cols-2 gap-6 overflow-hidden">
            {/* Left Panel - English (Reference) */}
            <div className="flex flex-col space-y-3 overflow-hidden">
              <div className="flex items-center justify-between h-9">
                <Label className="text-sm font-medium flex items-center gap-2">
                  🇺🇸 English (Reference)
                </Label>
              </div>

              {/* English Content Editor */}
              <div className="flex-1 flex flex-col overflow-hidden">
                {channel === 'email' ? (
                  <div className="flex-1 overflow-auto border rounded-md" data-testid="email-editor-en">
                    <TinyMCEEditor
                      licenseKey="gpl"
                      onInit={(evt, editor) => {
                        editorRefEN.current = editor;
                      }}
                      value={emailContentEN}
                      onEditorChange={(newContent) => setEmailContentEN(newContent)}
                      init={{
                        height: '100%',
                        menubar: false,
                        plugins: [
                          'advlist', 'autolink', 'lists', 'link', 'charmap',
                          'anchor', 'searchreplace', 'visualblocks', 'code', 'fullscreen',
                          'table', 'wordcount'
                        ],
                        toolbar: 'undo redo | blocks | ' +
                          'bold italic forecolor backcolor | alignleft aligncenter ' +
                          'alignright alignjustify | bullist numlist | ' +
                          'link | removeformat | code',
                        skin: false,
                        content_css: false,
                        content_style: [
                          contentCss,
                          contentUiCss,
                          'body { font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif; font-size: 14px; padding: 1rem; }'
                        ].join('\n'),
                      }}
                    />
                  </div>
                ) : (
                  <Textarea
                    id="sms-editor-en"
                    value={smsContentEN}
                    onChange={(e) => setSmsContentEN(e.target.value)}
                    className="flex-1 font-mono text-sm resize-none"
                    placeholder="Enter SMS message template..."
                    data-testid="textarea-sms-editor-en"
                  />
                )}
              </div>
            </div>

            {/* Right Panel - Target Language (Editable) */}
            <div className="flex flex-col space-y-3 overflow-hidden border-l pl-6">
              {/* Language Selector + Auto Translate */}
              <div className="flex items-center justify-between gap-4 h-9">
                <div className="flex items-center gap-2 flex-1">
                  <Select value={selectedTargetLang} onValueChange={setSelectedTargetLang}>
                    <SelectTrigger className="w-[180px] h-9" data-testid="select-target-language">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      {targetLanguages.map(lang => (
                        <SelectItem key={lang.code} value={lang.code}>
                          {lang.flag} {lang.name}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                  
                  {!versions[selectedTargetLang] && (
                    <Badge variant="outline" className="text-orange-600 border-orange-300">
                      No template yet
                    </Badge>
                  )}
                </div>
                
                <Button
                  variant="outline"
                  size="sm"
                  onClick={handleAutoTranslate}
                  disabled={isTranslating || !emailContentEN && !smsContentEN}
                  data-testid="button-auto-translate"
                >
                  {isTranslating ? (
                    <Loader2 className="h-4 w-4 mr-2 animate-spin" />
                  ) : (
                    <Languages className="h-4 w-4 mr-2" />
                  )}
                  Auto Translate
                </Button>
              </div>

              {/* Target Language Content Editor */}
              <div className="flex-1 flex flex-col overflow-hidden">
                {channel === 'email' ? (
                  <div className="flex-1 overflow-auto border rounded-md" data-testid="email-editor-target">
                    <TinyMCEEditor
                      licenseKey="gpl"
                      onInit={(evt, editor) => {
                        editorRefTarget.current = editor;
                      }}
                      value={emailContentTarget}
                      onEditorChange={(newContent) => {
                        setTargetContentMap(prev => ({
                          ...prev,
                          [selectedTargetLang]: { ...prev[selectedTargetLang], email: newContent }
                        }));
                      }}
                      init={{
                        height: '100%',
                        menubar: false,
                        plugins: [
                          'advlist', 'autolink', 'lists', 'link', 'charmap',
                          'anchor', 'searchreplace', 'visualblocks', 'code', 'fullscreen',
                          'table', 'wordcount'
                        ],
                        toolbar: 'undo redo | blocks | ' +
                          'bold italic forecolor backcolor | alignleft aligncenter ' +
                          'alignright alignjustify | bullist numlist | ' +
                          'link | removeformat | code',
                        skin: false,
                        content_css: false,
                        content_style: [
                          contentCss,
                          contentUiCss,
                          'body { font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif; font-size: 14px; padding: 1rem; }'
                        ].join('\n'),
                      }}
                    />
                  </div>
                ) : (
                  <div className="flex-1 flex flex-col space-y-2">
                    <Textarea
                      id="sms-editor-target"
                      value={smsContentTarget}
                      onChange={(e) => {
                        setTargetContentMap(prev => ({
                          ...prev,
                          [selectedTargetLang]: { ...prev[selectedTargetLang], sms: e.target.value }
                        }));
                      }}
                      className="flex-1 font-mono text-sm resize-none"
                      placeholder="Enter SMS message template..."
                      data-testid="textarea-sms-editor-target"
                    />
                    <div className="flex items-center justify-between text-xs text-muted-foreground">
                      <span>{smsCharCount} characters</span>
                      <span>{smsSegments} SMS segment{smsSegments !== 1 ? 's' : ''}</span>
                    </div>
                    {smsCharCount > 160 && (
                      <Alert>
                        <AlertCircle className="h-4 w-4" />
                        <AlertDescription className="text-xs">
                          Message will be sent as {smsSegments} separate SMS messages
                        </AlertDescription>
                      </Alert>
                    )}
                  </div>
                )}
              </div>

            </div>
          </div>

          {/* Footer Actions */}
          <div className="flex items-center justify-between pt-4 border-t">
            <div>
              {stateCode && stateCode !== 'Default' && templateTarget && (
                <Button
                  variant="outline"
                  size="sm"
                  onClick={handleReset}
                  disabled={resetMutation.isPending}
                  data-testid="button-reset-template"
                >
                  <RotateCcw className="h-4 w-4 mr-2" />
                  Reset to Default
                </Button>
              )}
            </div>
            <div className="flex gap-2">
              <Button
                variant="outline"
                onClick={() => setShowPreview(true)}
                data-testid="button-preview-template"
              >
                <Eye className="h-4 w-4 mr-2" />
                Preview
              </Button>
              <Button
                variant="outline"
                onClick={onClose}
                data-testid="button-cancel-edit"
              >
                Cancel
              </Button>
              <Button
                onClick={handleSaveAll}
                disabled={saveEnglishMutation.isPending || saveTargetMutation.isPending || createTargetMutation.isPending}
                data-testid="button-save-template"
              >
                <Save className="h-4 w-4 mr-2" />
                {(saveEnglishMutation.isPending || saveTargetMutation.isPending || createTargetMutation.isPending) ? 'Saving...' : 'Save All Changes'}
              </Button>
            </div>
          </div>
        </DialogContent>
      </Dialog>

      {/* Reset Confirmation Dialog */}
      <Dialog open={showResetConfirm} onOpenChange={setShowResetConfirm}>
        <DialogContent data-testid="dialog-reset-confirm">
          <DialogHeader>
            <DialogTitle>Reset to Default Template?</DialogTitle>
          </DialogHeader>
          <p className="text-sm text-muted-foreground">
            This will replace your customized {selectedLangInfo?.name} template with the default template. This action cannot be undone.
          </p>
          <div className="flex justify-end gap-2 mt-4">
            <Button
              variant="outline"
              onClick={() => setShowResetConfirm(false)}
              data-testid="button-cancel-reset"
            >
              Cancel
            </Button>
            <Button
              variant="destructive"
              onClick={confirmReset}
              disabled={resetMutation.isPending}
              data-testid="button-confirm-reset"
            >
              {resetMutation.isPending ? 'Resetting...' : 'Reset Template'}
            </Button>
          </div>
        </DialogContent>
      </Dialog>

      {/* Preview Dialog */}
      <Dialog open={showPreview} onOpenChange={setShowPreview}>
        <DialogContent className="max-w-4xl max-h-[80vh]" data-testid="dialog-preview">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <Eye className="h-5 w-5" />
              Template Preview - {metadata?.name || templateType}
            </DialogTitle>
          </DialogHeader>
          
          <div className="grid grid-cols-1 md:grid-cols-2 gap-6 mt-4">
            {/* English Preview */}
            <div className="space-y-3">
              <div className="flex items-center gap-2">
                <span className="text-lg">🇺🇸</span>
                <Label className="font-semibold">English</Label>
              </div>
              <ScrollArea className="h-[50vh] border rounded-lg">
                <div className="p-4">
                  {channel === 'email' ? (
                    <div
                      className="prose prose-sm max-w-none dark:prose-invert"
                      dangerouslySetInnerHTML={{ __html: englishPreview }}
                      data-testid="preview-english-email"
                    />
                  ) : (
                    <div className="p-3 bg-muted rounded-lg font-sans whitespace-pre-wrap" data-testid="preview-english-sms">
                      {englishPreview}
                    </div>
                  )}
                </div>
              </ScrollArea>
            </div>

            {/* Target Language Preview */}
            <div className="space-y-3">
              <div className="flex items-center gap-2">
                <span className="text-lg">{selectedLangInfo?.flag}</span>
                <Label className="font-semibold">{selectedLangInfo?.name}</Label>
              </div>
              <ScrollArea className="h-[50vh] border rounded-lg">
                <div className="p-4">
                  {channel === 'email' ? (
                    <div
                      className="prose prose-sm max-w-none dark:prose-invert"
                      dangerouslySetInnerHTML={{ __html: targetPreview }}
                      data-testid="preview-target-email"
                    />
                  ) : (
                    <div className="p-3 bg-muted rounded-lg font-sans whitespace-pre-wrap" data-testid="preview-target-sms">
                      {targetPreview}
                    </div>
                  )}
                </div>
              </ScrollArea>
            </div>
          </div>

          <div className="flex justify-end mt-4">
            <Button
              variant="outline"
              onClick={() => setShowPreview(false)}
              data-testid="button-close-preview"
            >
              Close
            </Button>
          </div>
        </DialogContent>
      </Dialog>
    </>
  );
}
