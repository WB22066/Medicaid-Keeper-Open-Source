import { useState, useRef, useEffect } from "react";
import { Download, Heart } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Label } from "@/components/ui/label";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Slider } from "@/components/ui/slider";
import { APP_NAME } from "@/config/app-config";

type BackgroundStyle = "solid" | "gradient" | "subtle-gradient";

export function ZoomBackgroundBuilder() {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const previewCanvasRef = useRef<HTMLCanvasElement>(null);
  
  // User inputs
  const [name, setName] = useState("");
  const [title, setTitle] = useState("");
  
  // Background settings
  const [backgroundStyle, setBackgroundStyle] = useState<BackgroundStyle>("gradient");
  const [backgroundColor1, setBackgroundColor1] = useState("#1e3a8a"); // blue-900
  const [backgroundColor2, setBackgroundColor2] = useState("#3b82f6"); // blue-500
  
  // Text settings
  const [fontFamily, setFontFamily] = useState("Inter");
  const [textColor, setTextColor] = useState("#ffffff");
  const [fontSize, setFontSize] = useState(72);
  const [titleFontSize, setTitleFontSize] = useState(48);
  
  // Logo settings
  const [logoSize, setLogoSize] = useState(80);
  const [logoX, setLogoX] = useState(100);
  const [logoY, setLogoY] = useState(100);
  
  // Text positioning
  const [textX, setTextX] = useState(960); // Center
  const [textY, setTextY] = useState(540); // Center

  // Load font
  useEffect(() => {
    const loadFont = async () => {
      const font = new FontFace('Inter', 'url(https://fonts.gstatic.com/s/inter/v12/UcCO3FwrK3iLTeHuS_fvQtMwCp50KnMw2boKoduKmMEVuLyfAZ9hiA.woff2)');
      await font.load();
      document.fonts.add(font);
      
      const openSans = new FontFace('Open Sans', 'url(https://fonts.gstatic.com/s/opensans/v34/memSYaGs126MiZpBA-UvWbX2vVnXBbObj2OVZyOOSr4dVJWUgsjZ0B4gaVI.woff2)');
      await openSans.load();
      document.fonts.add(openSans);
      
      const lato = new FontFace('Lato', 'url(https://fonts.gstatic.com/s/lato/v23/S6uyw4BMUTPHjx4wXiWtFCc.woff2)');
      await lato.load();
      document.fonts.add(lato);
    };
    
    loadFont();
  }, []);

  // Render canvas whenever settings change
  useEffect(() => {
    renderCanvas();
  }, [name, title, backgroundStyle, backgroundColor1, backgroundColor2, textColor, fontSize, titleFontSize, fontFamily, logoSize, logoX, logoY, textX, textY]);

  const renderCanvas = () => {
    const canvas = canvasRef.current;
    const previewCanvas = previewCanvasRef.current;
    if (!canvas || !previewCanvas) return;

    const ctx = canvas.getContext("2d");
    const previewCtx = previewCanvas.getContext("2d");
    if (!ctx || !previewCtx) return;

    // Set actual canvas size (1920x1080)
    canvas.width = 1920;
    canvas.height = 1080;
    
    // Set preview canvas size (scaled down)
    previewCanvas.width = 960;
    previewCanvas.height = 540;

    // Draw background
    if (backgroundStyle === "solid") {
      ctx.fillStyle = backgroundColor1;
      ctx.fillRect(0, 0, canvas.width, canvas.height);
    } else if (backgroundStyle === "gradient") {
      const gradient = ctx.createLinearGradient(0, 0, canvas.width, canvas.height);
      gradient.addColorStop(0, backgroundColor1);
      gradient.addColorStop(1, backgroundColor2);
      ctx.fillStyle = gradient;
      ctx.fillRect(0, 0, canvas.width, canvas.height);
    } else if (backgroundStyle === "subtle-gradient") {
      const gradient = ctx.createRadialGradient(canvas.width / 2, canvas.height / 2, 0, canvas.width / 2, canvas.height / 2, canvas.width * 0.7);
      gradient.addColorStop(0, backgroundColor1);
      gradient.addColorStop(1, backgroundColor2);
      ctx.fillStyle = gradient;
      ctx.fillRect(0, 0, canvas.width, canvas.height);
    }

    // Draw logo (heart icon)
    ctx.save();
    ctx.translate(logoX, logoY);
    ctx.strokeStyle = "#2563EB";
    ctx.lineWidth = 4;
    ctx.lineCap = "round";
    ctx.lineJoin = "round";
    
    const scale = logoSize / 24;
    ctx.scale(scale, scale);
    
    // Heart path from Lucide
    const heartPath = new Path2D("M20.84 4.61a5.5 5.5 0 0 0-7.78 0L12 5.67l-1.06-1.06a5.5 5.5 0 0 0-7.78 7.78l1.06 1.06L12 21.23l7.78-7.78 1.06-1.06a5.5 5.5 0 0 0 0-7.78z");
    ctx.stroke(heartPath);
    ctx.restore();

    // Draw name text
    if (name) {
      ctx.fillStyle = textColor;
      ctx.font = `600 ${fontSize}px ${fontFamily}, sans-serif`;
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.fillText(name, textX, textY);
    }

    // Draw title text
    if (title) {
      ctx.fillStyle = textColor;
      ctx.font = `400 ${titleFontSize}px ${fontFamily}, sans-serif`;
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.fillText(title, textX, textY + fontSize + 20);
    }

    // Copy to preview canvas (scaled down)
    previewCtx.drawImage(canvas, 0, 0, canvas.width, canvas.height, 0, 0, previewCanvas.width, previewCanvas.height);
  };

  const downloadBackground = () => {
    const canvas = canvasRef.current;
    if (!canvas) return;

    canvas.toBlob((blob) => {
      if (blob) {
        const url = URL.createObjectURL(blob);
        const link = document.createElement("a");
        link.href = url;
        link.download = `zoom-background-${name || APP_NAME.toLowerCase().replace(/\s+/g, '')}.png`;
        document.body.appendChild(link);
        link.click();
        document.body.removeChild(link);
        URL.revokeObjectURL(url);
      }
    }, "image/png", 0.95); // 95% quality for file size optimization
  };

  return (
    <Card>
      <CardHeader>
        <CardTitle className="flex items-center gap-2">
          <Heart className="w-5 h-5 text-blue-600" />
          Zoom Background Builder
        </CardTitle>
        <CardDescription>
          Create a professional Zoom background with your name, title, and the {APP_NAME} logo
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-6">
        {/* Preview */}
        <div>
          <Label className="mb-2 block">Preview (1920×1080px)</Label>
          <div className="border rounded-lg overflow-hidden bg-gray-100">
            <canvas 
              ref={previewCanvasRef} 
              className="w-full h-auto"
              style={{ maxWidth: "100%" }}
            />
          </div>
          {/* Hidden full-size canvas */}
          <canvas ref={canvasRef} className="hidden" />
        </div>

        {/* Name and Title */}
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <div className="space-y-2">
            <Label htmlFor="name">Name</Label>
            <Input
              id="name"
              placeholder="Enter your name"
              value={name}
              onChange={(e) => setName(e.target.value)}
              data-testid="input-name"
            />
          </div>
          <div className="space-y-2">
            <Label htmlFor="title">Title</Label>
            <Input
              id="title"
              placeholder="Enter your title"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              data-testid="input-title"
            />
          </div>
        </div>

        {/* Background Style */}
        <div className="space-y-2">
          <Label htmlFor="background-style">Background Style</Label>
          <Select value={backgroundStyle} onValueChange={(v) => setBackgroundStyle(v as BackgroundStyle)}>
            <SelectTrigger id="background-style" data-testid="select-background-style">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="solid">Solid Color</SelectItem>
              <SelectItem value="gradient">Linear Gradient</SelectItem>
              <SelectItem value="subtle-gradient">Radial Gradient (Subtle)</SelectItem>
            </SelectContent>
          </Select>
        </div>

        {/* Background Colors */}
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <div className="space-y-2">
            <Label htmlFor="bg-color-1">Background Color 1</Label>
            <div className="flex gap-2">
              <Input
                id="bg-color-1"
                type="color"
                value={backgroundColor1}
                onChange={(e) => setBackgroundColor1(e.target.value)}
                className="w-16 h-10 p-1"
                data-testid="input-bg-color-1"
              />
              <Input
                type="text"
                value={backgroundColor1}
                onChange={(e) => setBackgroundColor1(e.target.value)}
                className="flex-1"
              />
            </div>
          </div>
          {backgroundStyle !== "solid" && (
            <div className="space-y-2">
              <Label htmlFor="bg-color-2">Background Color 2</Label>
              <div className="flex gap-2">
                <Input
                  id="bg-color-2"
                  type="color"
                  value={backgroundColor2}
                  onChange={(e) => setBackgroundColor2(e.target.value)}
                  className="w-16 h-10 p-1"
                  data-testid="input-bg-color-2"
                />
                <Input
                  type="text"
                  value={backgroundColor2}
                  onChange={(e) => setBackgroundColor2(e.target.value)}
                  className="flex-1"
                />
              </div>
            </div>
          )}
        </div>

        {/* Text Settings */}
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <div className="space-y-2">
            <Label htmlFor="font-family">Font</Label>
            <Select value={fontFamily} onValueChange={setFontFamily}>
              <SelectTrigger id="font-family" data-testid="select-font">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="Inter">Inter</SelectItem>
                <SelectItem value="Open Sans">Open Sans</SelectItem>
                <SelectItem value="Lato">Lato</SelectItem>
              </SelectContent>
            </Select>
          </div>
          <div className="space-y-2">
            <Label htmlFor="text-color">Text Color</Label>
            <div className="flex gap-2">
              <Input
                id="text-color"
                type="color"
                value={textColor}
                onChange={(e) => setTextColor(e.target.value)}
                className="w-16 h-10 p-1"
                data-testid="input-text-color"
              />
              <Input
                type="text"
                value={textColor}
                onChange={(e) => setTextColor(e.target.value)}
                className="flex-1"
              />
            </div>
          </div>
        </div>

        {/* Font Sizes */}
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <div className="space-y-2">
            <Label>Name Font Size: {fontSize}px</Label>
            <Slider
              value={[fontSize]}
              onValueChange={([v]) => setFontSize(v)}
              min={32}
              max={120}
              step={4}
              data-testid="slider-name-size"
            />
          </div>
          <div className="space-y-2">
            <Label>Title Font Size: {titleFontSize}px</Label>
            <Slider
              value={[titleFontSize]}
              onValueChange={([v]) => setTitleFontSize(v)}
              min={24}
              max={80}
              step={4}
              data-testid="slider-title-size"
            />
          </div>
        </div>

        {/* Logo Settings */}
        <div className="space-y-2">
          <Label>Logo Size: {logoSize}px</Label>
          <Slider
            value={[logoSize]}
            onValueChange={([v]) => setLogoSize(v)}
            min={40}
            max={200}
            step={10}
            data-testid="slider-logo-size"
          />
        </div>

        {/* Logo Position */}
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <div className="space-y-2">
            <Label>Logo X Position: {logoX}px</Label>
            <Slider
              value={[logoX]}
              onValueChange={([v]) => setLogoX(v)}
              min={50}
              max={400}
              step={10}
              data-testid="slider-logo-x"
            />
          </div>
          <div className="space-y-2">
            <Label>Logo Y Position: {logoY}px</Label>
            <Slider
              value={[logoY]}
              onValueChange={([v]) => setLogoY(v)}
              min={50}
              max={400}
              step={10}
              data-testid="slider-logo-y"
            />
          </div>
        </div>

        {/* Text Position */}
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <div className="space-y-2">
            <Label>Text X Position: {textX}px</Label>
            <Slider
              value={[textX]}
              onValueChange={([v]) => setTextX(v)}
              min={0}
              max={1920}
              step={20}
              data-testid="slider-text-x"
            />
          </div>
          <div className="space-y-2">
            <Label>Text Y Position: {textY}px</Label>
            <Slider
              value={[textY]}
              onValueChange={([v]) => setTextY(v)}
              min={0}
              max={1080}
              step={20}
              data-testid="slider-text-y"
            />
          </div>
        </div>

        {/* Download Button */}
        <Button 
          onClick={downloadBackground} 
          className="w-full"
          data-testid="button-download-background"
        >
          <Download className="mr-2" size={16} />
          Download Zoom Background (PNG, 1920×1080)
        </Button>

        {/* Usage Tips */}
        <div className="pt-4 border-t">
          <Label className="mb-2 block text-sm font-semibold">Zoom Background Tips</Label>
          <ul className="text-xs text-muted-foreground space-y-1">
            <li>• File will be PNG format, optimized to stay under 5MB</li>
            <li>• 1920×1080px resolution (16:9) is perfect for Zoom</li>
            <li>• Logo is positioned in top-left corner (won't be covered by video)</li>
            <li>• Use sans-serif fonts with light colors over medium-tone backgrounds</li>
            <li>• Upload in Zoom: Settings → Background & Effects → Virtual Backgrounds → +</li>
          </ul>
        </div>
      </CardContent>
    </Card>
  );
}
