import { defineConfig } from "vite"
export default defineConfig({
  build: {
    license: { fileName: "THIRD-PARTY.txt" },
    rollupOptions: {
      output: {
        manualChunks(id) {
          if (id.includes("node_modules/@stellar/stellar-sdk") && id.includes("/xdr/"))
            return "stellar-xdr"
          if (
            id.includes("node_modules/react-dom/") ||
            id.includes("node_modules/react/") ||
            id.includes("node_modules/scheduler/")
          )
            return "react"
        },
      },
    },
  },
})
