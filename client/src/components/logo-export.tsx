import { useState } from "react";
import { Download, Heart } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Label } from "@/components/ui/label";
import { RadioGroup, RadioGroupItem } from "@/components/ui/radio-group";
import { APP_NAME } from "@/config/app-config";

type LogoVariant = "icon-only" | "horizontal-dark" | "horizontal-white";
type LogoFormat = "svg" | "png";

export function LogoExport() {
  const [variant, setVariant] = useState<LogoVariant>("horizontal-dark");
  const [format, setFormat] = useState<LogoFormat>("svg");

  const generateSVG = (variant: LogoVariant): string => {
    const heartPath = `M20.84 4.61a5.5 5.5 0 0 0-7.78 0L12 5.67l-1.06-1.06a5.5 5.5 0 0 0-7.78 7.78l1.06 1.06L12 21.23l7.78-7.78 1.06-1.06a5.5 5.5 0 0 0 0-7.78z`;

    if (variant === "icon-only") {
      return `<svg width="32" height="32" viewBox="0 0 24 24" fill="none" xmlns="http://www.w3.org/2000/svg">
  <path d="${heartPath}" fill="none" stroke="#2563EB" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/>
</svg>`;
    }

    const textColor = variant === "horizontal-white" ? "#FFFFFF" : "#0F172A";
    
    return `<svg width="210" height="40" viewBox="0 0 210 40" fill="none" xmlns="http://www.w3.org/2000/svg">
  <g transform="translate(4, 8)">
    <path d="${heartPath}" fill="none" stroke="#2563EB" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/>
  </g>
  <text x="32" y="27" font-family="system-ui, -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif" font-size="18" font-weight="600" letter-spacing="-0.02em" fill="${textColor}">${APP_NAME}</text>
</svg>`;
  };

  const downloadLogo = async () => {
    const svgContent = generateSVG(variant);
    
    if (format === "svg") {
      // Download as SVG
      const blob = new Blob([svgContent], { type: "image/svg+xml" });
      const url = URL.createObjectURL(blob);
      const link = document.createElement("a");
      link.href = url;
      link.download = `${APP_NAME.toLowerCase().replace(/\s+/g, '')}-logo-${variant}.svg`;
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);
      URL.revokeObjectURL(url);
    } else {
      // Convert to PNG
      const canvas = document.createElement("canvas");
      const ctx = canvas.getContext("2d");
      const img = new Image();
      
      // Set canvas size based on variant
      if (variant === "icon-only") {
        canvas.width = 128; // 4x scale for high resolution
        canvas.height = 128;
      } else {
        canvas.width = 880; // 4x scale for high resolution
        canvas.height = 160;
      }

      const svgBlob = new Blob([svgContent], { type: "image/svg+xml;charset=utf-8" });
      const svgUrl = URL.createObjectURL(svgBlob);

      img.onload = () => {
        if (ctx) {
          // No background - transparent PNG
          ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
          
          canvas.toBlob((blob) => {
            if (blob) {
              const url = URL.createObjectURL(blob);
              const link = document.createElement("a");
              link.href = url;
              link.download = `${APP_NAME.toLowerCase().replace(/\s+/g, '')}-logo-${variant}.png`;
              document.body.appendChild(link);
              link.click();
              document.body.removeChild(link);
              URL.revokeObjectURL(url);
            }
          }, "image/png");
        }
        URL.revokeObjectURL(svgUrl);
      };

      img.src = svgUrl;
    }
  };

  return (
    <Card>
      <CardHeader>
        <CardTitle className="flex items-center gap-2">
          <Heart className="w-5 h-5 text-blue-600" />
          {APP_NAME} Logo Export
        </CardTitle>
        <CardDescription>
          Download the {APP_NAME} logo in different formats and variants
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-6">
        {/* Preview */}
        <div>
          <Label className="mb-2 block">Preview</Label>
          <div 
            className={`border rounded-lg p-8 flex items-center justify-center ${
              variant === "horizontal-white" ? "bg-slate-800" : "bg-white"
            }`}
            style={{ minHeight: "120px" }}
          >
            {variant === "icon-only" ? (
              <Heart className="w-12 h-12 text-blue-600" />
            ) : (
              <div className="flex items-center gap-1.5">
                <Heart className="w-8 h-8 text-blue-600" />
                <span 
                  className={`text-xl font-semibold tracking-tight ${
                    variant === "horizontal-white" ? "text-white" : "text-slate-900"
                  }`}
                >
                  {APP_NAME}
                </span>
              </div>
            )}
          </div>
        </div>

        {/* Variant Selection */}
        <div className="space-y-3">
          <Label>Logo Variant</Label>
          <RadioGroup value={variant} onValueChange={(v) => setVariant(v as LogoVariant)}>
            <div className="flex items-center space-x-2">
              <RadioGroupItem value="icon-only" id="icon-only" />
              <Label htmlFor="icon-only" className="font-normal cursor-pointer">
                Icon Only (Blue Heart)
              </Label>
            </div>
            <div className="flex items-center space-x-2">
              <RadioGroupItem value="horizontal-dark" id="horizontal-dark" />
              <Label htmlFor="horizontal-dark" className="font-normal cursor-pointer">
                Horizontal (Dark Text)
              </Label>
            </div>
            <div className="flex items-center space-x-2">
              <RadioGroupItem value="horizontal-white" id="horizontal-white" />
              <Label htmlFor="horizontal-white" className="font-normal cursor-pointer">
                Horizontal (White Text - for dark backgrounds)
              </Label>
            </div>
          </RadioGroup>
        </div>

        {/* Format Selection */}
        <div className="space-y-3">
          <Label>File Format</Label>
          <RadioGroup value={format} onValueChange={(f) => setFormat(f as LogoFormat)}>
            <div className="flex items-center space-x-2">
              <RadioGroupItem value="svg" id="svg" />
              <Label htmlFor="svg" className="font-normal cursor-pointer">
                SVG (Vector - Scalable, best quality)
              </Label>
            </div>
            <div className="flex items-center space-x-2">
              <RadioGroupItem value="png" id="png" />
              <Label htmlFor="png" className="font-normal cursor-pointer">
                PNG (Transparent background - 4x resolution, 512px or 880px wide)
              </Label>
            </div>
          </RadioGroup>
        </div>

        {/* Download Button */}
        <Button 
          onClick={downloadLogo} 
          className="w-full"
          data-testid="button-download-logo"
        >
          <Download className="mr-2" size={16} />
          Download Logo
        </Button>

        {/* Static File Links */}
        <div className="pt-4 border-t">
          <Label className="mb-2 block text-sm text-muted-foreground">
            Or download pre-generated files:
          </Label>
          <div className="space-y-2 text-sm">
            <a 
              href="/docs/logo/logo-icon.svg" 
              download 
              className="block text-blue-600 hover:underline"
            >
              📄 logo-icon.svg
            </a>
            <a 
              href="/docs/logo/logo-horizontal.svg" 
              download 
              className="block text-blue-600 hover:underline"
            >
              📄 logo-horizontal.svg (dark text)
            </a>
            <a 
              href="/docs/logo/logo-horizontal-white.svg" 
              download 
              className="block text-blue-600 hover:underline"
            >
              📄 logo-horizontal-white.svg (white text)
            </a>
          </div>
        </div>
      </CardContent>
    </Card>
  );
}
