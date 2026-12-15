import Link from 'next/link';
import SquigglyLogo from '@/components/SquigglyLogo';

export default function Home() {
  return (
    <main className="flex min-h-screen flex-col items-center justify-center p-24 bg-linear-to-b from-neuro-light to-white">
      <div className="z-10 max-w-5xl w-full items-center justify-center text-center space-y-8">
        <h1 className="flex justify-center mb-4">
          <SquigglyLogo height={72} />
        </h1>
        <p className="text-2xl text-neuro-dark font-medium">
          EEG Assessment Platform
        </p>
        <p className="text-lg text-gray-800 max-w-2xl mx-auto">
          Rapid, transparent, open-source analysis of 19-channel EEG recordings, with age-matched z-scores against an open reference cohort
        </p>

        <div className="flex gap-4 justify-center mt-8">
          <Link
            href="/login"
            className="bg-neuro-primary text-white px-8 py-3 rounded-lg text-lg font-medium hover:bg-neuro-accent transition-colors shadow-lg"
          >
            Get Started
          </Link>
          <a
            href="https://alexni.ai/squiggly/"
            target="_blank"
            rel="noopener noreferrer"
            className="bg-white border-2 border-neuro-primary text-neuro-primary px-8 py-3 rounded-lg text-lg font-medium hover:bg-neuro-light transition-colors shadow-lg"
          >
            Learn More
          </a>
        </div>

        <div className="mt-12 grid grid-cols-1 md:grid-cols-3 gap-8 max-w-4xl mx-auto">
          <div className="bg-white p-6 rounded-lg shadow-md">
            <div className="text-3xl mb-3">🧠</div>
            <h3 className="font-semibold text-neuro-dark mb-2">Multi-Domain Analysis</h3>
            <p className="text-sm text-gray-800">
              Band power, coherence, connectivity, microstates, complexity and asymmetry
            </p>
          </div>
          <div className="bg-white p-6 rounded-lg shadow-md">
            <div className="text-3xl mb-3">📊</div>
            <h3 className="font-semibold text-neuro-dark mb-2">Interactive Visualizations</h3>
            <p className="text-sm text-gray-800">
              Brain maps by band or 1 Hz bin, z-score maps, coherence maps and a full EEG viewer
            </p>
          </div>
          <div className="bg-white p-6 rounded-lg shadow-md">
            <div className="text-3xl mb-3">📈</div>
            <h3 className="font-semibold text-neuro-dark mb-2">Reference Cohort Z-Scores</h3>
            <p className="text-sm text-gray-800">
              Compare with about 870 healthy adults of the same age, from open datasets
            </p>
          </div>
          <div className="bg-white p-6 rounded-lg shadow-md">
            <div className="text-3xl mb-3">🧹</div>
            <h3 className="font-semibold text-neuro-dark mb-2">Automatic Artifact Cleaning</h3>
            <p className="text-sm text-gray-800">
              GEDAI denoising or ASR + ICA, with the cleaned signal shown beside the original
            </p>
          </div>
          <div className="bg-white p-6 rounded-lg shadow-md">
            <div className="text-3xl mb-3">🤖</div>
            <h3 className="font-semibold text-neuro-dark mb-2">AI Assistant Access</h3>
            <p className="text-sm text-gray-800">
              Connect Claude or ChatGPT to read your analyses through a read-only MCP server
            </p>
          </div>
          <div className="bg-white p-6 rounded-lg shadow-md">
            <div className="text-3xl mb-3">🔒</div>
            <h3 className="font-semibold text-neuro-dark mb-2">Private & Secure</h3>
            <p className="text-sm text-gray-800">
              Project-level privacy with role-based access control
            </p>
          </div>
        </div>

        {/* Open Source Footer */}
        <div className="mt-16 pt-8 border-t border-gray-200 text-center">
          <p className="text-gray-800 mb-2">
            Squiggly is free and open-source software released under the{' '}
            <a
              href="https://github.com/alexdni/squiggly/blob/main/LICENSE"
              target="_blank"
              rel="noopener noreferrer"
              className="text-neuro-primary hover:text-neuro-accent font-medium underline"
            >
              MIT License
            </a>
          </p>
          <p className="text-gray-700 text-sm">
            Created by{' '}
            <a
              href="https://github.com/alexdni"
              target="_blank"
              rel="noopener noreferrer"
              className="text-neuro-primary hover:text-neuro-accent font-medium"
            >
              Alex Ni
            </a>
          </p>
        </div>
      </div>
    </main>
  );
}
