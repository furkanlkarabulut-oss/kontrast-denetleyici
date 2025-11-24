/**
 * Color Contrast Checker & Advanced Color Picker
 * Fully custom implementation with Figma-style picker logic.
 */

// --- Color Conversion Utilities ---

const ColorUtils = {
    hexToRgb: (hex) => {
        const shorthandRegex = /^#?([a-f\d])([a-f\d])([a-f\d])$/i;
        hex = hex.replace(shorthandRegex, (m, r, g, b) => r + r + g + g + b + b);
        const result = /^#?([a-f\d]{2})([a-f\d]{2})([a-f\d]{2})$/i.exec(hex);
        return result ? {
            r: parseInt(result[1], 16),
            g: parseInt(result[2], 16),
            b: parseInt(result[3], 16)
        } : null;
    },

    rgbToHex: (r, g, b) => {
        return "#" + ((1 << 24) + (r << 16) + (g << 8) + b).toString(16).slice(1).toUpperCase();
    },

    rgbToHsv: (r, g, b) => {
        r /= 255; g /= 255; b /= 255;
        const max = Math.max(r, g, b), min = Math.min(r, g, b);
        let h, s, v = max;
        const d = max - min;
        s = max === 0 ? 0 : d / max;

        if (max === min) {
            h = 0;
        } else {
            switch (max) {
                case r: h = (g - b) / d + (g < b ? 6 : 0); break;
                case g: h = (b - r) / d + 2; break;
                case b: h = (r - g) / d + 4; break;
            }
            h /= 6;
        }
        return { h: h * 360, s: s * 100, v: v * 100 };
    },

    hsvToRgb: (h, s, v) => {
        h /= 360; s /= 100; v /= 100;
        let r, g, b;
        const i = Math.floor(h * 6);
        const f = h * 6 - i;
        const p = v * (1 - s);
        const q = v * (1 - f * s);
        const t = v * (1 - (1 - f) * s);

        switch (i % 6) {
            case 0: r = v; g = t; b = p; break;
            case 1: r = q; g = v; b = p; break;
            case 2: r = p; g = v; b = t; break;
            case 3: r = p; g = q; b = v; break;
            case 4: r = t; g = p; b = v; break;
            case 5: r = v; g = p; b = q; break;
        }
        return { r: Math.round(r * 255), g: Math.round(g * 255), b: Math.round(b * 255) };
    },

    // WCAG Luminance
    getLuminance: (r, g, b) => {
        const a = [r, g, b].map(v => {
            v /= 255;
            return v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4);
        });
        return a[0] * 0.2126 + a[1] * 0.7152 + a[2] * 0.0722;
    },

    // Contrast Ratio
    getContrastRatio: (lum1, lum2) => {
        const brightest = Math.max(lum1, lum2);
        const darkest = Math.min(lum1, lum2);
        return (brightest + 0.05) / (darkest + 0.05);
    }
};

// --- Color Blindness Simulation ---
const VisionSimulation = {
    simulate: (rgb, type) => {
        const { r, g, b } = rgb;
        // Simplified matrices
        let matrix;
        switch (type) {
            case 'protanopia': // Red blind
                matrix = [0.567, 0.433, 0, 0.558, 0.442, 0, 0, 0.242, 0.758]; break;
            case 'deuteranopia': // Green blind
                matrix = [0.625, 0.375, 0, 0.7, 0.3, 0, 0, 0.3, 0.7]; break;
            case 'tritanopia': // Blue blind
                matrix = [0.95, 0.05, 0, 0, 0.433, 0.567, 0, 0.475, 0.525]; break;
            case 'achromatopsia': // Monochromacy
                matrix = [0.299, 0.587, 0.114, 0.299, 0.587, 0.114, 0.299, 0.587, 0.114]; break;
            default: return rgb;
        }
        const r_new = r * matrix[0] + g * matrix[1] + b * matrix[2];
        const g_new = r * matrix[3] + g * matrix[4] + b * matrix[5];
        const b_new = r * matrix[6] + g * matrix[7] + b * matrix[8];
        return {
            r: Math.min(255, Math.max(0, Math.round(r_new))),
            g: Math.min(255, Math.max(0, Math.round(g_new))),
            b: Math.min(255, Math.max(0, Math.round(b_new)))
        };
    }
};

// --- Advanced Color Picker Logic ---
class ColorPicker {
    constructor(app) {
        this.app = app;
        this.activeTarget = null; // 'text' or 'bg'
        this.hsv = { h: 0, s: 0, v: 100 };

        // Elements
        this.popover = document.getElementById('colorPickerPopover');
        this.overlay = document.getElementById('pickerOverlay');
        this.saturationArea = document.getElementById('saturationArea');
        this.saturationCursor = document.getElementById('saturationCursor');
        this.hueSlider = document.getElementById('hueSlider');
        this.hexInput = document.getElementById('pickerHexInput');
        this.rInput = document.getElementById('pickerRInput');
        this.gInput = document.getElementById('pickerGInput');
        this.bInput = document.getElementById('pickerBInput');
        this.closeBtn = document.getElementById('closePicker');
        this.tabs = document.querySelectorAll('.picker-tab');
        this.palettesGrid = document.querySelector('.palettes-grid-large');

        this.init();
    }

    init() {
        // Close events
        this.overlay.addEventListener('click', () => this.close());
        this.closeBtn.addEventListener('click', () => this.close());

        // Saturation Grid Interactions
        this.saturationArea.addEventListener('mousedown', (e) => this.startDrag(e, 'saturation'));

        // Hue Slider Interactions
        this.hueSlider.addEventListener('input', (e) => {
            this.hsv.h = parseFloat(e.target.value);
            this.updateFromHsv();
        });

        // Manual Inputs
        this.hexInput.addEventListener('input', (e) => this.handleHexInput(e.target.value));
        this.hexInput.addEventListener('blur', () => this.updateInputs()); // Reset on blur if invalid

        [this.rInput, this.gInput, this.bInput].forEach(input => {
            input.addEventListener('input', () => this.handleRgbInput());
        });

        // Tabs
        this.tabs.forEach(tab => {
            tab.addEventListener('click', () => {
                this.tabs.forEach(t => t.classList.remove('active'));
                tab.classList.add('active');

                document.querySelectorAll('.picker-content').forEach(c => c.classList.remove('active'));
                document.getElementById(`tab-${tab.dataset.tab}`).classList.add('active');
            });
        });

        // Generate Palettes
        this.generatePalettes();
    }

    open(target, initialHex) {
        this.activeTarget = target;
        this.popover.classList.remove('hidden');
        this.overlay.classList.remove('hidden');

        // Position Popover (Simple centering handled by CSS, but we could do relative positioning here)
        // For now, CSS centering is fine as per request for "modal/popup" feel.

        // Set initial color
        const rgb = ColorUtils.hexToRgb(initialHex);
        if (rgb) {
            this.hsv = ColorUtils.rgbToHsv(rgb.r, rgb.g, rgb.b);
            this.updateUI();
        }
    }

    close() {
        this.popover.classList.add('hidden');
        this.overlay.classList.add('hidden');
        this.activeTarget = null;
    }

    startDrag(e, type) {
        const handleDrag = (e) => {
            const rect = this.saturationArea.getBoundingClientRect();
            let x = e.clientX - rect.left;
            let y = e.clientY - rect.top;

            // Clamp
            x = Math.max(0, Math.min(x, rect.width));
            y = Math.max(0, Math.min(y, rect.height));

            const s = (x / rect.width) * 100;
            const v = 100 - (y / rect.height) * 100;

            this.hsv.s = s;
            this.hsv.v = v;
            this.updateFromHsv();
        };

        handleDrag(e); // Initial click

        const stopDrag = () => {
            document.removeEventListener('mousemove', handleDrag);
            document.removeEventListener('mouseup', stopDrag);
        };

        document.addEventListener('mousemove', handleDrag);
        document.addEventListener('mouseup', stopDrag);
    }

    updateFromHsv() {
        this.updateUI();

        // Notify App
        const rgb = ColorUtils.hsvToRgb(this.hsv.h, this.hsv.s, this.hsv.v);
        const hex = ColorUtils.rgbToHex(rgb.r, rgb.g, rgb.b);
        this.app.setColor(this.activeTarget, hex);
    }

    handleHexInput(hex) {
        if (/^#[0-9A-F]{6}$/i.test(hex)) {
            const rgb = ColorUtils.hexToRgb(hex);
            this.hsv = ColorUtils.rgbToHsv(rgb.r, rgb.g, rgb.b);
            this.updateUI(false); // Don't update hex input
            this.app.setColor(this.activeTarget, hex);
        }
    }

    handleRgbInput() {
        const r = parseInt(this.rInput.value) || 0;
        const g = parseInt(this.gInput.value) || 0;
        const b = parseInt(this.bInput.value) || 0;

        this.hsv = ColorUtils.rgbToHsv(r, g, b);
        this.updateUI(false); // Don't update RGB inputs (avoid cursor jump)

        const hex = ColorUtils.rgbToHex(r, g, b);
        this.app.setColor(this.activeTarget, hex);
    }

    updateUI(updateInputs = true) {
        const rgb = ColorUtils.hsvToRgb(this.hsv.h, this.hsv.s, this.hsv.v);
        const hex = ColorUtils.rgbToHex(rgb.r, rgb.g, rgb.b);
        const pureHue = ColorUtils.hsvToRgb(this.hsv.h, 100, 100);
        const pureHueHex = ColorUtils.rgbToHex(pureHue.r, pureHue.g, pureHue.b);

        // Update Saturation Grid Background
        this.saturationArea.style.backgroundColor = pureHueHex;

        // Update Cursor Position
        this.saturationCursor.style.left = `${this.hsv.s}%`;
        this.saturationCursor.style.top = `${100 - this.hsv.v}%`;
        this.saturationCursor.style.backgroundColor = hex;

        // Update Hue Slider
        this.hueSlider.value = this.hsv.h;

        // Update Inputs
        if (updateInputs) {
            this.hexInput.value = hex;
            this.rInput.value = rgb.r;
            this.gInput.value = rgb.g;
            this.bInput.value = rgb.b;
        } else {
            // If we skipped updating inputs, we should still ensure the other set is updated
            // E.g. if Hex changed, update RGB
            if (document.activeElement === this.hexInput) {
                this.rInput.value = rgb.r;
                this.gInput.value = rgb.g;
                this.bInput.value = rgb.b;
            } else {
                this.hexInput.value = hex;
            }
        }
    }

    updateInputs() {
        // Force refresh inputs from current HSV state
        this.updateUI(true);
    }

    generatePalettes() {
        const colors = [
            '#ef4444', '#f97316', '#f59e0b', '#eab308', '#84cc16',
            '#22c55e', '#10b981', '#14b8a6', '#06b6d4', '#0ea5e9',
            '#3b82f6', '#6366f1', '#8b5cf6', '#a855f7', '#d946ef',
            '#ec4899', '#f43f5e', '#000000', '#ffffff', '#64748b'
        ];

        this.palettesGrid.innerHTML = '';
        colors.forEach(color => {
            const btn = document.createElement('button');
            btn.className = 'palette-item';
            btn.style.backgroundColor = color;
            btn.addEventListener('click', () => {
                this.handleHexInput(color);
                this.updateInputs();
            });
            this.palettesGrid.appendChild(btn);
        });
    }
}

// --- Main App Logic ---

class App {
    constructor() {
        this.state = {
            textColor: '#FFFFFF',
            bgColor: '#000000',
            visionType: 'normal'
        };

        this.elements = {
            textColorInput: document.getElementById('textColorInput'),
            bgColorInput: document.getElementById('bgColorInput'),
            textColorPreview: document.getElementById('textColorPreview'),
            bgColorPreview: document.getElementById('bgColorPreview'),
            swapBtn: document.getElementById('swapColors'),

            // Results
            contrastRatio: document.getElementById('contrastRatio'),
            overallStatus: document.getElementById('overallStatus'),
            aaNormal: document.getElementById('aaNormal'),
            aaLarge: document.getElementById('aaLarge'),
            aaaNormal: document.getElementById('aaaNormal'),
            aaaLarge: document.getElementById('aaaLarge'),

            // Preview
            previewContent: document.querySelector('.preview-content'),
            previewBtn: document.querySelector('.preview-btn'),
            previewInput: document.querySelector('.preview-input'),
            visionSelect: document.getElementById('visionSimulation'),

            // Dark Mode
            darkModeToggle: document.getElementById('darkModeToggle')
        };

        this.picker = new ColorPicker(this);
        this.init();
    }

    init() {
        this.addEventListeners();
        this.updateAll();
    }

    addEventListeners() {
        // Inputs
        this.elements.textColorInput.addEventListener('input', (e) => this.handleMainInput(e.target.value, 'text'));
        this.elements.bgColorInput.addEventListener('input', (e) => this.handleMainInput(e.target.value, 'bg'));

        // Open Picker
        this.elements.textColorPreview.addEventListener('click', () => this.picker.open('text', this.state.textColor));
        this.elements.bgColorPreview.addEventListener('click', () => this.picker.open('bg', this.state.bgColor));

        // Swap
        this.elements.swapBtn.addEventListener('click', () => {
            const temp = this.state.textColor;
            this.state.textColor = this.state.bgColor;
            this.state.bgColor = temp;
            this.updateAll();
        });

        // Vision Simulation
        this.elements.visionSelect.addEventListener('change', (e) => {
            this.state.visionType = e.target.value;
            this.updatePreviewColors();
        });

        // Dark Mode
        this.elements.darkModeToggle.addEventListener('click', () => {
            const isDark = document.documentElement.getAttribute('data-theme') === 'dark';
            document.documentElement.setAttribute('data-theme', isDark ? 'light' : 'dark');

            this.elements.darkModeToggle.querySelector('.sun-icon').style.display = isDark ? 'block' : 'none';
            this.elements.darkModeToggle.querySelector('.moon-icon').style.display = isDark ? 'none' : 'block';
        });
    }

    handleMainInput(hex, type) {
        if (/^#[0-9A-F]{6}$/i.test(hex)) {
            if (type === 'text') this.state.textColor = hex;
            else this.state.bgColor = hex;
            this.updateAll(false);
        }
    }

    setColor(target, hex) {
        if (target === 'text') this.state.textColor = hex;
        else this.state.bgColor = hex;
        this.updateAll();
    }

    updateAll(updateInputs = true) {
        // Update Inputs
        if (updateInputs) {
            this.elements.textColorInput.value = this.state.textColor;
            this.elements.bgColorInput.value = this.state.bgColor;
        }

        // Update Previews
        this.elements.textColorPreview.style.backgroundColor = this.state.textColor;
        this.elements.bgColorPreview.style.backgroundColor = this.state.bgColor;

        // Calculate Results
        this.calculateResults();

        // Update Live Preview
        this.updatePreviewColors();
    }

    calculateResults() {
        const rgb1 = ColorUtils.hexToRgb(this.state.textColor);
        const rgb2 = ColorUtils.hexToRgb(this.state.bgColor);

        if (!rgb1 || !rgb2) return;

        const lum1 = ColorUtils.getLuminance(rgb1.r, rgb1.g, rgb1.b);
        const lum2 = ColorUtils.getLuminance(rgb2.r, rgb2.g, rgb2.b);
        const ratio = ColorUtils.getContrastRatio(lum1, lum2);

        // Display Ratio
        this.elements.contrastRatio.textContent = ratio.toFixed(2);

        // Determine Status
        this.updateStatus(ratio);
    }

    updateStatus(ratio) {
        const setStatus = (el, pass) => {
            el.textContent = pass ? 'Geçer' : 'Kaldı';
            el.className = pass ? 'wcag-value grade-pass' : 'wcag-value grade-fail';
            el.style.color = pass ? 'var(--color-success)' : 'var(--color-error)';
        };

        setStatus(this.elements.aaNormal, ratio >= 4.5);
        setStatus(this.elements.aaLarge, ratio >= 3.0);
        setStatus(this.elements.aaaNormal, ratio >= 7.0);
        setStatus(this.elements.aaaLarge, ratio >= 4.5);

        let label = 'ZAYIF';
        let color = 'var(--color-error)';
        if (ratio >= 7.0) { label = 'MÜKEMMEL'; color = 'var(--color-success)'; }
        else if (ratio >= 4.5) { label = 'İYİ'; color = 'var(--color-success)'; }
        else if (ratio >= 3.0) { label = 'ORTA'; color = 'var(--color-warning)'; }

        this.elements.overallStatus.textContent = label;
        this.elements.overallStatus.style.backgroundColor = color;
    }

    updatePreviewColors() {
        let textRgb = ColorUtils.hexToRgb(this.state.textColor);
        let bgRgb = ColorUtils.hexToRgb(this.state.bgColor);

        // Apply Simulation
        if (this.state.visionType !== 'normal') {
            textRgb = VisionSimulation.simulate(textRgb, this.state.visionType);
            bgRgb = VisionSimulation.simulate(bgRgb, this.state.visionType);
        }

        const textHex = ColorUtils.rgbToHex(textRgb.r, textRgb.g, textRgb.b);
        const bgHex = ColorUtils.rgbToHex(bgRgb.r, bgRgb.g, bgRgb.b);

        // Apply to Preview Area
        const content = this.elements.previewContent;
        content.style.color = textHex;
        content.style.backgroundColor = bgHex;

        this.elements.previewBtn.style.color = bgHex;
        this.elements.previewBtn.style.backgroundColor = textHex;

        this.elements.previewInput.style.borderColor = textHex;
        this.elements.previewInput.style.color = textHex;
    }
}

// Initialize App
document.addEventListener('DOMContentLoaded', () => {
    new App();
});
