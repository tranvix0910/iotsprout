import Image from "next/image";
import icon from "./icon.svg";

export default function Home() {
  return (
    <main className="mx-auto flex w-full max-w-3xl flex-1 flex-col justify-center gap-6 px-6 py-24">
      <Image src={icon} alt="" width={72} height={72} priority />
      <h1 className="text-4xl font-bold tracking-tight">IoTSprout</h1>
      <p className="text-lg text-stone-300">
        Learn IoT step by step: wire a circuit, write the code, and run an
        Arduino simulation right in your browser.
      </p>
      <p className="font-mono text-sm text-signal">Under construction.</p>
    </main>
  );
}
