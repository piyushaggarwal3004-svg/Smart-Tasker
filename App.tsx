import React, { useState, useEffect, useCallback } from 'react';
import { Plus, CheckCircle, Circle, Trash2, List, Calendar, Sparkles } from 'lucide-react';
import { Task, FilterStatus } from './types';
import { TaskList } from './components/TaskList';
import { AddTaskModal } from './components/AddTaskModal';
import { FilterBar } from './components/FilterBar';

const App: React.FC = () => {
  const [tasks, setTasks] = useState<Task[]>(() => {
    const saved = localStorage.getItem('smarttasker-tasks');
    if (saved) {
      try {
        return JSON.parse(saved);
      } catch (e) {
        return [];
      }
    }
    return [
      {
        id: '1',
        title: 'Welcome to SmartTasker',
        description: 'Try adding a new task or use the AI generator!',
        completed: false,
        createdAt: Date.now()
      }
    ];
  });

  const [filter, setFilter] = useState<FilterStatus>(FilterStatus.All);
  const [isModalOpen, setIsModalOpen] = useState(false);

  useEffect(() => {
    localStorage.setItem('smarttasker-tasks', JSON.stringify(tasks));
  }, [tasks]);

  const addTask = (title: string, description: string) => {
    const newTask: Task = {
      id: crypto.randomUUID(),
      title,
      description,
      completed: false,
      createdAt: Date.now(),
    };
    setTasks(prev => [newTask, ...prev]);
  };

  const addMultipleTasks = (newTasks: { title: string; description: string }[]) => {
    const tasksToAdd: Task[] = newTasks.map(t => ({
      id: crypto.randomUUID(),
      title: t.title,
      description: t.description,
      completed: false,
      createdAt: Date.now(),
    }));
    setTasks(prev => [...tasksToAdd, ...prev]);
  };

  const toggleTask = (id: string) => {
    setTasks(prev => prev.map(task => 
      task.id === id ? { ...task, completed: !task.completed } : task
    ));
  };

  const deleteTask = (id: string) => {
    setTasks(prev => prev.filter(task => task.id !== id));
  };

  const filteredTasks = tasks.filter(task => {
    if (filter === FilterStatus.Completed) return task.completed;
    if (filter === FilterStatus.Pending) return !task.completed;
    return true;
  });

  const stats = {
    total: tasks.length,
    completed: tasks.filter(t => t.completed).length,
    pending: tasks.filter(t => !t.completed).length
  };

  return (
    <div className="min-h-screen bg-gray-50 text-gray-900 pb-20">
      {/* Header */}
      <header className="bg-white border-b border-gray-200 sticky top-0 z-10">
        <div className="max-w-3xl mx-auto px-4 sm:px-6 lg:px-8 h-16 flex items-center justify-between">
          <div className="flex items-center space-x-2">
            <div className="bg-primary text-white p-2 rounded-lg">
              <CheckCircle size={20} />
            </div>
            <h1 className="text-xl font-bold bg-clip-text text-transparent bg-gradient-to-r from-primary to-purple-600">
              SmartTasker
            </h1>
          </div>
          <button
            onClick={() => setIsModalOpen(true)}
            className="flex items-center space-x-2 bg-primary hover:bg-indigo-600 text-white px-4 py-2 rounded-lg transition-all shadow-md hover:shadow-lg active:scale-95 text-sm font-medium"
          >
            <Plus size={18} />
            <span>New Task</span>
          </button>
        </div>
      </header>

      <main className="max-w-3xl mx-auto px-4 sm:px-6 lg:px-8 py-8 space-y-6">
        
        {/* Stats & Filter */}
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="flex space-x-4 text-sm text-gray-500">
            <div className="flex items-center space-x-1">
              <span className="font-semibold text-gray-900">{stats.total}</span>
              <span>Tasks</span>
            </div>
            <div className="flex items-center space-x-1">
              <span className="font-semibold text-green-600">{stats.completed}</span>
              <span>Done</span>
            </div>
            <div className="flex items-center space-x-1">
              <span className="font-semibold text-orange-500">{stats.pending}</span>
              <span>Pending</span>
            </div>
          </div>
          <FilterBar currentFilter={filter} onFilterChange={setFilter} />
        </div>

        {/* Task List */}
        <div className="min-h-[400px]">
          <TaskList 
            tasks={filteredTasks} 
            onToggle={toggleTask} 
            onDelete={deleteTask} 
          />
        </div>
      </main>

      <AddTaskModal 
        isOpen={isModalOpen} 
        onClose={() => setIsModalOpen(false)} 
        onAdd={addTask}
        onAddMultiple={addMultipleTasks}
      />
    </div>
  );
};

export default App;