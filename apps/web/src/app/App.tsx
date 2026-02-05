import { useState } from 'react';

function App() {
  const [count, setCount] = useState(0);

  return (
    <div className="min-h-screen bg-gradient-to-br from-blue-50 to-indigo-100">
      <div className="container mx-auto px-4 py-16">
        <div className="max-w-2xl mx-auto text-center">
          <h1 className="text-5xl font-bold text-gray-900 mb-4">
            Welcome to Whereto
          </h1>
          <p className="text-xl text-gray-600 mb-8">
            Multi-service local booking platform
          </p>

          <div className="bg-white rounded-lg shadow-lg p-8 mb-8">
            <h2 className="text-2xl font-semibold mb-4">
              Getting Started
            </h2>
            <p className="text-gray-600 mb-6">
              Your monorepo is set up and ready. Start building!
            </p>

            <button
              onClick={() => setCount((count) => count + 1)}
              className="bg-primary-600 hover:bg-primary-700 text-white font-semibold py-3 px-6 rounded-lg transition-colors"
            >
              Count: {count}
            </button>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
            <div className="bg-white rounded-lg p-6 shadow">
              <div className="text-3xl mb-2">📚</div>
              <h3 className="font-semibold mb-2">Documentation</h3>
              <p className="text-sm text-gray-600">
                Check the specs folder for implementation guides
              </p>
            </div>

            <div className="bg-white rounded-lg p-6 shadow">
              <div className="text-3xl mb-2">🚀</div>
              <h3 className="font-semibold mb-2">Next Steps</h3>
              <p className="text-sm text-gray-600">
                Implement Auth domain from 01-AUTH.md
              </p>
            </div>

            <div className="bg-white rounded-lg p-6 shadow">
              <div className="text-3xl mb-2">💡</div>
              <h3 className="font-semibold mb-2">Tech Stack</h3>
              <p className="text-sm text-gray-600">
                React, NestJS, Prisma, PostgreSQL
              </p>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}

export default App;
