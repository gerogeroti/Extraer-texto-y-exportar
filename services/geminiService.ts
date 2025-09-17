
import { GoogleGenAI } from "@google/genai";

const fileToGenerativePart = (dataUrl: string) => {
  const parts = dataUrl.split(';');
  if (parts.length < 2 || !parts[0].includes(':') || !parts[1].includes(',')) {
    throw new Error("Invalid data URL format");
  }
  const mimeType = parts[0].split(':')[1];
  const base64Data = parts[1].split(',')[1];

  return {
    inlineData: {
      mimeType,
      data: base64Data,
    },
  };
};

export const extractTextFromImage = async (imageDataUrl: string): Promise<string> => {
  if (!process.env.API_KEY) {
    throw new Error("API_KEY environment variable is not set.");
  }

  try {
    const ai = new GoogleGenAI({ apiKey: process.env.API_KEY });
    const imagePart = fileToGenerativePart(imageDataUrl);

    const response = await ai.models.generateContent({
      model: 'gemini-2.5-flash',
      contents: {
        parts: [
          imagePart,
          { text: "Extract the text from this image. Provide only the text itself, with no additional commentary or formatting. If no text is visible, return an empty string." }
        ],
      },
    });

    return response.text.trim();
  } catch (error) {
    console.error("Error extracting text from image:", error);
    if (error instanceof Error) {
        throw new Error(`Failed to extract text: ${error.message}`);
    }
    throw new Error("An unknown error occurred while extracting text.");
  }
};
